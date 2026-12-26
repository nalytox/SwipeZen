import {
  EmployerProfileSchema,
  type EmployerProfile,
  type EmployerProfileInput,
} from '@swipzen/shared/employer'
import { apiFetch } from '../client'

export function getOwnProfile(): Promise<EmployerProfile> {
  return apiFetch('/employers/me', { schema: EmployerProfileSchema })
}

export function saveOwnProfile(input: EmployerProfileInput): Promise<EmployerProfile> {
  return apiFetch('/employers/me', { method: 'PUT', body: input, schema: EmployerProfileSchema })
}

export function removeCompanyImage(): Promise<EmployerProfile> {
  return apiFetch('/employers/me/image', { method: 'DELETE', schema: EmployerProfileSchema })
}
