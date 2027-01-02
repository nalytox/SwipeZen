import { z } from 'zod'
import { RoleSchema } from './enums'

export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Ingresa un correo válido.' }).max(254))

export const PasswordSchema = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres.')
  .max(128, 'La contraseña no puede superar los 128 caracteres.')
  .regex(/[A-Za-z]/, 'La contraseña debe incluir al menos una letra.')
  .regex(/\d/, 'La contraseña debe incluir al menos un número.')

export const RegisterInputSchema = z.object({
  email: EmailSchema,
  password: PasswordSchema,
  role: RoleSchema,
})
export type RegisterInput = z.infer<typeof RegisterInputSchema>

export const LoginInputSchema = z.object({ email: EmailSchema, password: z.string().min(1) })
export type LoginInput = z.infer<typeof LoginInputSchema>

export const ForgotPasswordInputSchema = z.object({ email: EmailSchema })
export type ForgotPasswordInput = z.infer<typeof ForgotPasswordInputSchema>

export const ResetPasswordInputSchema = z.object({
  token: z.string().min(1),
  password: PasswordSchema,
})
export type ResetPasswordInput = z.infer<typeof ResetPasswordInputSchema>

export const RefreshInputSchema = z.object({ refreshToken: z.string().optional() })
export type RefreshInput = z.infer<typeof RefreshInputSchema>

export const AuthUserSchema = z.object({ id: z.uuid(), email: EmailSchema, role: RoleSchema })
export type AuthUser = z.infer<typeof AuthUserSchema>

export const AuthResponseSchema = z.object({
  accessToken: z.string(),
  user: AuthUserSchema,
  refreshToken: z.string().optional(),
})
export type AuthResponse = z.infer<typeof AuthResponseSchema>
