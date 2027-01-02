import type { ApplicationStatus, JobStatus } from '@swipzen/shared/common'

export function formatName({
  firstName,
  lastName,
}: {
  firstName: string
  lastName: string
}): string {
  return `${firstName} ${lastName}`
}

export function formatPlace(...parts: (string | null)[]): string {
  return parts.filter(Boolean).join(', ')
}

const dayFormat = new Intl.DateTimeFormat('es-419', { dateStyle: 'long' })

export function formatDay(isoDate: string): string {
  return dayFormat.format(new Date(isoDate))
}

const JOB_STATUS: Record<JobStatus, string> = {
  DRAFT: 'Borrador, sin publicar',
  ACTIVE: 'Activa',
  PAUSED: 'Pausada',
  CLOSED: 'Cerrada',
}

export function describeStatus(status: JobStatus): string {
  return `${JOB_STATUS[status]}.`
}

// Without PENDING, which is not news but work to do and has its own place on the screen.
const COUNTS: [ApplicationStatus, singular: string, plural: string][] = [
  ['ACCEPTED', 'aceptada', 'aceptadas'],
  ['REJECTED', 'rechazada', 'rechazadas'],
  ['WITHDRAWN', 'retirada', 'retiradas'],
  ['MATCH', 'Match', 'Matches'],
]

export function describeJob(job: {
  status: JobStatus
  counts: Record<ApplicationStatus, number>
}): string {
  if (job.status === 'DRAFT') return describeStatus(job.status)
  const status = JOB_STATUS[job.status]
  const parts = COUNTS.map(([key, singular, plural]) => {
    const count = job.counts[key]
    return count > 0 ? `${count} ${count === 1 ? singular : plural}` : ''
  }).filter(Boolean)
  if (parts.length > 0) return `${status}. ${parts.join(', ')}.`
  return job.counts.PENDING > 0 ? `${status}.` : `${status}, sin postulaciones.`
}

export function telHref(phone: string): string {
  const number = phone
    .trim()
    // The "(0)" of an international number is only dialed inside its country.
    .replace(/^(\+.*?)\(0\)/, '$1')
    .replace(/(?!^\+)\D/g, '')
  return `tel:${number}`
}
