import path from 'node:path'
import dotenv from 'dotenv'
import { z } from 'zod'

export type S3Config = {
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
}

export type SmtpConfig = {
  transport: 'smtp'
  host: string
  port: number
  from: string
  auth?: { user: string; pass: string }
}

export type Env = {
  nodeEnv: 'development' | 'test' | 'production'
  port: number
  databaseUrl: string
  webOrigins: string[]
  jwtAccessSecret: string
  storageDir: string
  // Solo viene con STORAGE_PROVIDER=s3.
  s3?: S3Config
  mail: { transport: 'memory' } | SmtpConfig
  authRateLimit: number
  trustProxyHops: number
  // Sin ella la API no entrega la web, como en desarrollo.
  webDistDir?: string
}

const apiRoot = path.resolve(import.meta.dirname, '../..')

const positiveInt = z.coerce.number().int().positive()

// Está en un repo público: quien lo lea podría firmar tokens de cualquier cuenta.
const EXAMPLE_SECRET = 'cambia-esto-por-un-secreto-largo'

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: positiveInt.default(3000),
    DATABASE_URL: z.url(),
    WEB_ORIGIN: z
      .string()
      .transform((origins) => origins.split(','))
      .pipe(z.array(z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin))),
    JWT_ACCESS_SECRET: z.string().min(32),
    STORAGE_DIR: z.string().min(1).default('./storage'),
    AUTH_RATE_LIMIT: positiveInt.default(10),
    // Una cantidad y no true: con true, cualquiera inventa su IP y se salta el límite.
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    WEB_DIST_DIR: z.string().min(1).optional(),
  })
  .refine((vars) => vars.NODE_ENV !== 'production' || vars.JWT_ACCESS_SECRET !== EXAMPLE_SECRET, {
    path: ['JWT_ACCESS_SECRET'],
    error: 'En producción no puede ser el de .env.example',
  })
  .and(
    z.discriminatedUnion('MAIL_TRANSPORT', [
      z.object({ MAIL_TRANSPORT: z.literal('memory') }),
      z
        .object({
          MAIL_TRANSPORT: z.literal('smtp'),
          SMTP_HOST: z.string().min(1),
          SMTP_PORT: positiveInt,
          SMTP_USER: z.string().min(1).optional(),
          SMTP_PASSWORD: z.string().min(1).optional(),
          MAIL_FROM: z.string().min(1),
        })
        .refine((vars) => !vars.SMTP_USER || vars.SMTP_PASSWORD, {
          path: ['SMTP_PASSWORD'],
          error: 'Falta la clave de SMTP_USER',
        })
        .refine((vars) => !vars.SMTP_PASSWORD || vars.SMTP_USER, {
          path: ['SMTP_USER'],
          error: 'Falta el usuario de SMTP_PASSWORD',
        }),
    ]),
  )
  .and(
    z.discriminatedUnion('STORAGE_PROVIDER', [
      z.object({ STORAGE_PROVIDER: z.literal('local').default('local') }),
      z.object({
        STORAGE_PROVIDER: z.literal('s3'),
        S3_ENDPOINT: z.url({ protocol: /^https?$/ }),
        S3_REGION: z.string().min(1),
        S3_BUCKET: z.string().min(1),
        S3_ACCESS_KEY_ID: z.string().min(1),
        S3_SECRET_ACCESS_KEY: z.string().min(1),
      }),
    ]),
  )

type Vars = z.infer<typeof EnvSchema>

function mailConfig(vars: Vars): Env['mail'] {
  if (vars.MAIL_TRANSPORT === 'memory') return { transport: 'memory' }
  const { SMTP_HOST: host, SMTP_PORT: port, SMTP_USER: user, SMTP_PASSWORD: pass } = vars
  const auth = user && pass ? { user, pass } : undefined
  return { transport: 'smtp', host, port, from: vars.MAIL_FROM, auth }
}

function s3Config(vars: Vars): S3Config | undefined {
  if (vars.STORAGE_PROVIDER !== 's3') return undefined
  return {
    endpoint: vars.S3_ENDPOINT,
    region: vars.S3_REGION,
    bucket: vars.S3_BUCKET,
    accessKeyId: vars.S3_ACCESS_KEY_ID,
    secretAccessKey: vars.S3_SECRET_ACCESS_KEY,
  }
}

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = EnvSchema.safeParse(source)
  if (!result.success) {
    throw new Error(`Variables de entorno inválidas:\n${z.prettifyError(result.error)}`)
  }
  const vars = result.data
  return {
    nodeEnv: vars.NODE_ENV,
    port: vars.PORT,
    databaseUrl: vars.DATABASE_URL,
    webOrigins: vars.WEB_ORIGIN,
    jwtAccessSecret: vars.JWT_ACCESS_SECRET,
    storageDir: path.resolve(apiRoot, vars.STORAGE_DIR),
    s3: s3Config(vars),
    mail: mailConfig(vars),
    authRateLimit: vars.AUTH_RATE_LIMIT,
    trustProxyHops: vars.TRUST_PROXY_HOPS,
    webDistDir: vars.WEB_DIST_DIR && path.resolve(apiRoot, vars.WEB_DIST_DIR),
  }
}

// Un solo .env en la raíz; dotenv no pisa variables que ya vienen en el entorno.
dotenv.config({ path: path.resolve(apiRoot, '../../.env'), quiet: true })

export const env = parseEnv(process.env)

// Provisorio: sin esto los archivos irían al disco local sin avisar. Se borra al agregar el proveedor.
if (env.s3) throw new Error('STORAGE_PROVIDER=s3 todavía no está disponible: usa local')
