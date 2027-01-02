import { z } from 'zod'
import { EmailSchema, EmployerPublicSchema, ImageShapeSchema } from '../common'
import { optional, optionalText, requiredText } from './fields'

export const EmployerProfileInputSchema = z
  .object({
    companyName: requiredText(120),
    description: optionalText(2000),
    city: optionalText(100),
    country: optionalText(100),
    contactEmail: optional(EmailSchema),
    phone: optional(
      z
        .string()
        // Algunas agendas copian el número entre marcas de dirección, que no se ven.
        .overwrite((value) => value.replace(/\p{Cf}/gu, ''))
        .trim()
        // El primer grupo exige al menos ocho dígitos: '--------' también calza con el resto.
        .regex(
          /^(?=(?:\D*\d){8})\+?[\d\s()-]{8,20}$/,
          'Escribe un teléfono válido, por ejemplo +56 9 1234 5678.',
        ),
    ),
    // optionalText descarta el carácter nulo, que z.url deja pasar en la ruta y Postgres no guarda.
    website: optionalText(300).pipe(
      z
        .url({ protocol: /^https?$/, error: 'Escribe la dirección completa, con https://' })
        .nullable(),
    ),
  })
  .refine(({ contactEmail, phone }) => contactEmail || phone, {
    path: ['contactEmail'],
    error: 'Deja un correo o un teléfono, para que puedan contactarte.',
    // Por defecto espera a que los demás campos estén bien, y el aviso saldría en un segundo intento.
    when: ({ value }) => typeof value === 'object' && value !== null,
  })
export type EmployerProfileInput = z.infer<typeof EmployerProfileInputSchema>

// Lo que la empresa ve de sí misma: su ficha pública más el contacto.
export const EmployerProfileSchema = EmployerPublicSchema.extend({
  contactEmail: z.string().nullable(),
  phone: z.string().nullable(),
})
export type EmployerProfile = z.infer<typeof EmployerProfileSchema>

export const CompanyImageQuerySchema = z.object({ shape: ImageShapeSchema })
export type CompanyImageQuery = z.infer<typeof CompanyImageQuerySchema>
