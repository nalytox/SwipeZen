import type {
  AuthUser,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
} from '@swipzen/shared/common'
import argon2 from 'argon2'
import { env } from '../../config/env'
import { Prisma, type User } from '../../generated/prisma/client'
import { AppError } from '../../lib/errors'
import { signAccessToken } from '../../lib/jwt'
import { logger } from '../../lib/logger'
import { mailer } from '../../lib/mailer'
import { prisma } from '../../lib/prisma'
import {
  createOpaqueToken,
  createRefreshToken,
  hashToken,
  nextRefreshToken,
  REFRESH_GRACE_MS,
  REFRESH_TOKEN_TTL_MS,
  RESET_TOKEN_TTL_MS,
  sessionIdOf,
} from './auth.tokens'

export type Session = { accessToken: string; refreshToken: string; user: AuthUser }

// Hash de bytes al azar: comparar contra él tarda lo mismo que contra el de una cuenta real.
const DECOY_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$qPwdoFF9ymAk4xG6SFPo/g$NUR8i2GKIOkDx+64ege72uHE//X1q3yaw23tyyDldzs'

const userFields = { id: true, email: true, role: true } satisfies Prisma.UserSelect

// Copia campo por campo para que passwordHash nunca llegue a la respuesta.
function toSession({ id, email, role }: AuthUser, refreshToken: string): Session {
  return { accessToken: signAccessToken({ id, role }), refreshToken, user: { id, email, role } }
}

function refreshTokenRow(token: string) {
  return { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS) }
}

// Una fila vencida ya no sirve para nada. Si no se puede borrar, la borra el próximo intento.
async function deleteExpired(deletion: Promise<unknown>): Promise<void> {
  await deletion.catch((err: unknown) => {
    logger.error({ err }, 'No se pudieron borrar los tokens vencidos')
  })
}

async function startSession({ passwordHash, ...user }: User): Promise<Session> {
  const { sessionId, token } = createRefreshToken()
  await prisma.$transaction(async (tx) => {
    // Si la contraseña cambió mientras se revisaba, esta sesión escaparía al cierre (D-023).
    // FOR SHARE espera un cambio en curso, y uno que llegue después espera a esta sesión.
    const unchanged = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM users
      WHERE id = ${user.id}::uuid AND password_hash = ${passwordHash} FOR SHARE`
    if (unchanged.length === 0) throw new AppError('INVALID_CREDENTIALS')
    await tx.refreshToken.create({
      data: { ...refreshTokenRow(token), id: sessionId, userId: user.id },
    })
  })
  await deleteExpired(prisma.refreshToken.deleteMany({ where: { expiresAt: { lte: new Date() } } }))
  return toSession(user, token)
}

export async function register({ email, password, role }: RegisterInput): Promise<Session> {
  const passwordHash = await argon2.hash(password)
  const user = await prisma.user
    .create({ data: { email, passwordHash, role } })
    .catch((err: unknown) => {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppError('EMAIL_TAKEN')
      }
      throw err
    })
  return startSession(user)
}

export async function login({ email, password }: LoginInput): Promise<Session> {
  const user = await prisma.user.findUnique({ where: { email } })
  const passwordMatches = await argon2.verify(user?.passwordHash ?? DECOY_HASH, password)
  if (!user || !passwordMatches) throw new AppError('INVALID_CREDENTIALS')
  return startSession(user)
}

export async function refresh(refreshToken: string | undefined): Promise<Session> {
  const id = refreshToken && sessionIdOf(refreshToken)
  if (!id) throw new AppError('UNAUTHENTICATED')
  const next = nextRefreshToken(refreshToken)
  const now = new Date()
  const graceStart = new Date(now.getTime() - REFRESH_GRACE_MS)
  const open = { id, revokedAt: null, expiresAt: { gt: now } }

  // Un solo UPDATE: de dos llamadas simultáneas con el mismo token, solo una encuentra la fila.
  const [rotated] = await prisma.refreshToken.updateManyAndReturn({
    where: { ...open, tokenHash: hashToken(refreshToken), updatedAt: { lte: graceStart } },
    data: refreshTokenRow(next),
    select: { user: { select: userFields } },
  })
  if (rotated) return toSession(rotated.user, next)

  // No escribe: si moviera updatedAt, repetir el token alargaría el plazo.
  const recent = await prisma.refreshToken.findFirst({
    where: {
      ...open,
      tokenHash: { in: [hashToken(refreshToken), hashToken(next)] },
      updatedAt: { gt: graceStart },
    },
    select: { tokenHash: true, user: { select: userFields } },
  })
  if (recent) {
    const isCurrent = recent.tokenHash === hashToken(refreshToken)
    return toSession(recent.user, isCurrent ? refreshToken : next)
  }

  // Entre dos rotaciones pasan 10 segundos o más: cualquier otro token ya es una copia (D-024).
  const [closed] = await prisma.refreshToken.updateManyAndReturn({
    where: open,
    data: { revokedAt: now },
    select: { userId: true },
  })
  if (closed) logger.warn({ userId: closed.userId }, 'Refresh token repetido: se cerró la sesión')
  throw new AppError('UNAUTHENTICATED')
}

export async function logout(refreshToken: string | undefined): Promise<void> {
  const id = refreshToken && sessionIdOf(refreshToken)
  if (!id) return
  await prisma.refreshToken.updateMany({ where: { id }, data: { revokedAt: new Date() } })
}

// El límite por IP no impide llenarle el correo a otra persona desde varias redes.
const MAX_RESET_LINKS = 3
const RESET_LINKS_WINDOW_MS = 15 * 60 * 1000

export async function requestPasswordReset(email: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) return
  await deleteExpired(
    prisma.passwordResetToken.deleteMany({ where: { expiresAt: { lte: new Date() } } }),
  )
  const { token, tokenHash } = createOpaqueToken()
  const isSaved = await prisma.$transaction(async (tx) => {
    // Los pedidos de la misma cuenta pasan de a uno, o varios juntos contarían lo mismo.
    await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${user.id}::uuid FOR NO KEY UPDATE`
    const since = new Date(Date.now() - RESET_LINKS_WINDOW_MS)
    const recent = await tx.passwordResetToken.count({
      where: { userId: user.id, createdAt: { gt: since } },
    })
    if (recent >= MAX_RESET_LINKS) return false
    await tx.passwordResetToken.create({
      data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) },
    })
    return true
  })
  if (!isSaved) return
  try {
    await mailer.send({
      to: user.email,
      subject: 'Restablece tu contraseña de SwipeZen',
      text: `Hola:

Para elegir una contraseña nueva, abre este enlace:

${env.webOrigins[0]}/recuperar?token=${token}

Dura 1 hora y sirve una sola vez. Si no lo pediste, ignora este correo: tu contraseña no cambia.
`,
    })
  } catch (error) {
    // Un correo que no salió no gasta el tope.
    await prisma.passwordResetToken.deleteMany({ where: { tokenHash } })
    throw error
  }
}

export async function resetPassword({ token, password }: ResetPasswordInput): Promise<void> {
  // Fuera de la transacción: argon2 es lento y retendría la conexión y las filas.
  const passwordHash = await argon2.hash(password)
  await prisma.$transaction(async (tx) => {
    const now = new Date()
    const valid = { tokenHash: hashToken(token), usedAt: null, expiresAt: { gt: now } }
    const link = await tx.passwordResetToken.findFirst({
      where: valid,
      select: { userId: true },
    })
    if (!link) throw new AppError('TOKEN_INVALID')
    const { userId } = link
    // La cuenta va primero: dos enlaces de la misma persona hacen fila aquí y no se bloquean entre sí.
    await tx.user.update({ where: { id: userId }, data: { passwordHash } })
    // Otro enlace pudo ganar durante la espera; el error deshace el cambio de contraseña.
    const { count } = await tx.passwordResetToken.updateMany({
      where: valid,
      data: { usedAt: now },
    })
    if (count === 0) throw new AppError('TOKEN_INVALID')
    await tx.passwordResetToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: now },
    })
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    })
  })
}

export async function getMe(userId: string): Promise<AuthUser> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: userFields })
  if (!user) throw new AppError('UNAUTHENTICATED')
  return user
}
