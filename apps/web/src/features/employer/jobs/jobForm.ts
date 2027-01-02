import {
  CONTRACT_TYPES,
  EXPERIENCE_LEVELS,
  JOB_CATEGORIES,
  WORK_SCHEDULES,
} from '@swipzen/shared/common'
import {
  JobOfferInputSchema,
  type JobOfferForEmployer,
  type JobOfferInput,
} from '@swipzen/shared/employer'
import { fieldErrors, type FieldErrors } from '../../auth/formErrors'
import { comunaName } from '../../candidate/comunas'

export type JobForm = {
  title: string
  companyName: string
  modality: string
  comunaCode: string
  contractType: string
  workSchedule: string
  category: string
  experienceLevel: string
  educationLevel: string
  language: string
  isInclusive: boolean
  salaryMin: string
  salaryMax: string
  salaryCurrency: string
  summary: string
  sectionExperience: string
  sectionProfile: string
  sectionResponsibilities: string
  sectionBenefits: string
}

// AppSelect keeps the empty value for its placeholder, which cannot be chosen again.
export const NOT_ASKED = 'No pide'

export function emptyJobForm(companyName: string): JobForm {
  return {
    title: '',
    companyName,
    modality: '',
    comunaCode: '',
    contractType: '',
    workSchedule: '',
    category: '',
    experienceLevel: '',
    educationLevel: NOT_ASKED,
    language: NOT_ASKED,
    isInclusive: false,
    salaryMin: '',
    salaryMax: '',
    salaryCurrency: 'CLP',
    summary: '',
    sectionExperience: '',
    sectionProfile: '',
    sectionResponsibilities: '',
    sectionBenefits: '',
  }
}

export function toJobForm(job: JobOfferForEmployer): JobForm {
  return {
    title: job.title,
    companyName: job.companyName,
    modality: job.modality,
    comunaCode: job.comunaCode ?? '',
    contractType: listed(CONTRACT_TYPES, job.contractType),
    workSchedule: listed(WORK_SCHEDULES, job.workSchedule),
    category: listed(JOB_CATEGORIES, job.category),
    experienceLevel: listed(EXPERIENCE_LEVELS, job.experienceLevel),
    educationLevel: job.educationLevel ?? NOT_ASKED,
    language: job.language ?? NOT_ASKED,
    isInclusive: job.isInclusive,
    salaryMin: formatAmount(String(job.salaryMin ?? '')),
    salaryMax: formatAmount(String(job.salaryMax ?? '')),
    salaryCurrency: job.salaryCurrency ?? 'CLP',
    summary: job.summary,
    sectionExperience: job.sectionExperience,
    sectionProfile: job.sectionProfile,
    sectionResponsibilities: job.sectionResponsibilities,
    sectionBenefits: job.sectionBenefits ?? '',
  }
}

// The fields nobody touched follow the offer, so that saving does not bring back old values.
export function updateJobForm(form: JobForm, before: JobForm, after: JobForm) {
  const old = new Map(Object.entries(before))
  const written = new Map(Object.entries(form))
  const untouched = Object.entries(after).filter(([key]) => written.get(key) === old.get(key))
  Object.assign(form, Object.fromEntries(untouched))
}

export function isJobFormChanged(form: JobForm, saved: JobForm): boolean {
  const old = new Map(Object.entries(saved))
  return Object.entries(form).some(([key, value]) => value !== old.get(key))
}

// An offer older than D-028 may bring something else, or nothing: then it has to be chosen.
function listed(list: readonly string[], value: string | null): string {
  return value !== null && list.includes(value) ? value : ''
}

// What JobOfferInputSchema takes. Where a comuna is needed, none goes as an invalid code: Zod checks
// that it is missing only when nothing else is wrong, and here all the errors come at once.
export function toJobInput(form: JobForm, saved: JobOfferForEmployer | null = null): unknown {
  const salaryMin = toAmount(form.salaryMin)
  const salaryMax = toAmount(form.salaryMax)
  const hasSalary = salaryMin !== null || salaryMax !== null
  const comunaCode = form.comunaCode || (form.modality === 'REMOTE' ? null : 'none')

  return {
    ...form,
    // Without text the API would put the name of the profile, and here it is required.
    companyName: form.companyName.trim() ? form.companyName : false,
    comunaCode,
    // An older offer may say more than its comuna, like "Quilicura, Santiago".
    location:
      saved && comunaCode === saved.comunaCode
        ? saved.location
        : (comunaName(form.comunaCode) ?? 'Chile'),
    educationLevel: form.educationLevel === NOT_ASKED ? null : form.educationLevel,
    language: form.language === NOT_ASKED ? null : form.language,
    salaryMin,
    salaryMax,
    salaryCurrency: hasSalary ? form.salaryCurrency : null,
  }
}

export function checkJobForm(
  form: JobForm,
  saved: JobOfferForEmployer | null = null,
): { input?: JobOfferInput; errors: FieldErrors } {
  const { data, error } = JobOfferInputSchema.safeParse(toJobInput(form, saved))
  const errors = error ? fieldErrors(error) : {}
  // Zod compares the salaries only when nothing else is wrong, and here all the errors come at once.
  const min = toAmount(form.salaryMin)
  const max = toAmount(form.salaryMax)
  if (min && max && min > max) {
    errors.salaryMax ??= 'El sueldo máximo no puede ser menor que el mínimo.'
  }
  return { input: data, errors }
}

// NaN when it is not an amount. Reading "1.200,50" as 120050 would be worse than asking again.
function toAmount(text: string): number | null {
  if (!text.trim()) return null
  const amount = text.replace('$', '').trim()
  return /^(\d+|\d{1,3}([.\s]\d{3})+)$/.test(amount) ? Number(amount.replace(/\D/g, '')) : NaN
}

export function formatAmount(text: string): string {
  const amount = toAmount(text) ?? NaN
  return Number.isSafeInteger(amount) ? amount.toLocaleString('es-CL') : text
}
