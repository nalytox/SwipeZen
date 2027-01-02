import type { JobOfferCard, Modality } from '@swipzen/shared/common'

const LOCALE = 'es-419'

export const MODALITY_LABELS: Record<Modality, string> = {
  ONSITE: 'Presencial',
  HYBRID: 'Híbrido',
  REMOTE: 'Remoto',
}

// Latin American Spanish groups with commas, and in Chile "1,800" reads as one point eight.
const amount = new Intl.NumberFormat('es-CL')

export function formatSalary({
  salaryMin,
  salaryMax,
  salaryCurrency,
}: Pick<JobOfferCard, 'salaryMin' | 'salaryMax' | 'salaryCurrency'>): string {
  if (!salaryCurrency || (salaryMin === null && salaryMax === null)) return 'Sueldo a convenir'
  const symbol = salaryCurrency === 'CLP' ? '$' : `${salaryCurrency}\u00a0`
  if (salaryMin === null) return `Hasta ${symbol}${amount.format(salaryMax ?? 0)}`
  const from = `${symbol}${amount.format(salaryMin)}`
  if (salaryMax === null) return `Desde ${from}`
  return salaryMax === salaryMin ? from : `${from} a ${amount.format(salaryMax)}`
}

// The place is free text, and a remote offer may already say so.
export function describePlace({
  location,
  modality,
}: Pick<JobOfferCard, 'location' | 'modality'>): string {
  const label = MODALITY_LABELS[modality]
  const saysIt = location.toLowerCase().startsWith(label.toLowerCase())
  return saysIt ? location : `${label} en ${location}`
}

export function formatDate(datetime: string): string {
  return new Date(datetime).toLocaleDateString(LOCALE, { dateStyle: 'long' })
}

// A date without time is parsed as UTC: in the local zone it could fall in the previous month.
function formatMonth(date: string): string {
  return new Date(date).toLocaleDateString(LOCALE, {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function formatPeriod(startDate: string, endDate: string | null): string {
  if (!endDate && new Date(startDate) > new Date()) return `desde ${formatMonth(startDate)}`
  return `${formatMonth(startDate)} – ${endDate ? formatMonth(endDate) : 'actualidad'}`
}
