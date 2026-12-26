import {
  COMUNAS,
  CONTRACT_TYPES,
  EXPERIENCE_LEVELS,
  JOB_CATEGORIES,
  WORK_SCHEDULES,
  type Comuna,
} from '@swipzen/shared/common'
import {
  JobOfferInputSchema,
  type JobOfferForEmployer,
  type JobOfferInput,
} from '@swipzen/shared/employer'
import { fieldErrors, type FieldErrors } from '../../auth/formErrors'

export type JobForm = {
  title: string
  companyName: string
  modality: string
  comuna: string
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
    comuna: '',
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
    comuna: COMUNAS.find(({ code }) => code === job.comunaCode)?.name ?? '',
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

// An offer older than D-028 may bring something else, or nothing: then it has to be chosen.
function listed(list: readonly string[], value: string | null): string {
  return value !== null && list.includes(value) ? value : ''
}

// What JobOfferInputSchema takes. A comuna that is not on the list goes as an invalid code.
export function toJobInput(form: JobForm): unknown {
  const comuna = findComuna(form.comuna)
  const hasNoPlace = form.modality === 'REMOTE' && !form.comuna.trim()
  const salaryMin = toAmount(form.salaryMin)
  const salaryMax = toAmount(form.salaryMax)
  const hasSalary = salaryMin !== null || salaryMax !== null

  return {
    ...form,
    // Without text the API would put the name of the profile, and here it is required.
    companyName: form.companyName.trim() ? form.companyName : false,
    comunaCode: hasNoPlace ? null : (comuna?.code ?? 'unknown'),
    location: comuna?.name ?? 'Chile',
    educationLevel: form.educationLevel === NOT_ASKED ? null : form.educationLevel,
    language: form.language === NOT_ASKED ? null : form.language,
    salaryMin,
    salaryMax,
    salaryCurrency: hasSalary ? form.salaryCurrency : null,
  }
}

export function checkJobForm(form: JobForm): { input?: JobOfferInput; errors: FieldErrors } {
  const { data, error } = JobOfferInputSchema.safeParse(toJobInput(form))
  const errors = error ? fieldErrors(error) : {}
  // Zod compares the salaries only when nothing else is wrong, and here all the errors come at once.
  const min = toAmount(form.salaryMin)
  const max = toAmount(form.salaryMax)
  if (min && max && min > max) {
    errors.salaryMax ??= 'El sueldo máximo no puede ser menor que el mínimo.'
  }
  return { input: data, errors }
}

// NFD splits "ñ" into "n" and its mark, so keeping only the letters also drops the accents.
function toKey(text: string): string {
  return text
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z]/g, '')
}

const COMUNA_BY_KEY = new Map(COMUNAS.map((comuna) => [toKey(comuna.name), comuna]))

export function findComuna(text: string): Comuna | undefined {
  return COMUNA_BY_KEY.get(toKey(text))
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
