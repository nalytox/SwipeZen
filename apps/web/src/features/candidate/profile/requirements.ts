import type { CandidateProfile, Resume } from '@swipzen/shared/candidate'
import { isProfileComplete, type ProfileFields } from '@swipzen/shared/common'

// The names the form uses, for every field of the minimum (C-08).
const MINIMUM_LABELS: Record<keyof ProfileFields, string> = {
  firstName: 'Nombre',
  lastName: 'Apellido',
  phone: 'Teléfono',
  city: 'Ciudad',
  country: 'País',
  profession: 'Profesión',
}
const listFormat = new Intl.ListFormat('es')

export function currentResume(resumes: Resume[]): Resume | undefined {
  return resumes.find(({ isCurrent }) => isCurrent)
}

function missingFields(profile: CandidateProfile | null): string | null {
  if (profile && isProfileComplete(profile)) return null
  const keys = Object.keys(MINIMUM_LABELS) as (keyof ProfileFields)[]
  return listFormat.format(
    keys.filter((key) => !profile?.[key]?.trim()).map((key) => MINIMUM_LABELS[key]),
  )
}

// What applying takes (C-08): the fields above and a CV. While the CVs are null, nothing is known
// about them.
export function describeMissing(
  profile: CandidateProfile | null,
  resumes: Resume[] | null,
): string | null {
  const fields = missingFields(profile)
  const needsResume = resumes !== null && !currentResume(resumes)
  if (!fields) return needsResume ? 'Para postular solo te falta subir tu CV.' : null
  const sentence = `Para postular te falta completar: ${fields}.`
  return needsResume ? `${sentence} También te falta subir tu CV.` : sentence
}
