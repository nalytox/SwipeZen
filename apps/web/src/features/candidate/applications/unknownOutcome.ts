import type { ApplicationForCandidate } from '@swipzen/shared/common'

// For someone who is no longer on the screen, where the list would say how it ended. Not even a
// refusal is certain: an earlier try may have arrived without its answer.
export function unknownOutcome(
  { jobOffer }: ApplicationForCandidate,
  wanted: 'WITHDRAWN' | 'MATCH',
): string {
  return wanted === 'MATCH'
    ? `No sabemos si tu Match con ${jobOffer.companyName} quedó confirmado. Revísalo en Postulaciones.`
    : `No sabemos si se retiró tu postulación a «${jobOffer.title}». Revísala en Postulaciones.`
}
