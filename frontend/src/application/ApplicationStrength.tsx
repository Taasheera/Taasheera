import { useState } from 'react'
import AssistantText from '../assistant/AssistantText'
import { askAssistant } from '../assistant/api'
import { checkApplication, type CheckReport } from './api'
import './strength.css'

type Rating = 'strong' | 'fair' | 'weak'
const LABEL: Record<Rating, string> = { strong: 'Strong', fair: 'Fair', weak: 'Needs work' }

// The headline rating is deterministic, from the same check the server runs: anything blocking or a
// document that disagrees with the passport means "Needs work"; a refusal-risk or other warning means
// "Fair"; nothing flagged means "Strong". It is never a chance of approval: only the embassy decides.
function rate(report: CheckReport): Rating {
  if (!report.ready || report.issues.some(issue => issue.kind === 'inconsistent' && issue.document_id)) return 'weak'
  return report.issues.some(issue => issue.severity === 'warning') ? 'fair' : 'strong'
}

const PROMPT = 'Review how strong my visa application is against the common reasons embassies refuse visas. ' +
  'Cover these five areas, one short line each, in this format: "Area: Strong / Fair / Needs work. Why. What to do." ' +
  'Areas: ties to my home country (job, family, property), funds for the trip, travel history, purpose and itinerary, ' +
  'consistency between my answers and documents. Base it only on my answers and the check results you can see. ' +
  'Do not estimate a chance or percentage of approval.'

// "Application strength" (Sprint 5 demo): the check's rating plus the assistant's explanation per refusal factor.
export default function ApplicationStrength({ applicationId }: { applicationId: string }) {
  const [rating, setRating] = useState<Rating | null>(null)
  const [review, setReview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run() {
    setBusy(true)
    setError('')
    try {
      setRating(rate(await checkApplication(applicationId)))
      setReview((await askAssistant(PROMPT, 'application', [], applicationId)).reply)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not review your application. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="strength" aria-labelledby="strength-title">
    <div className="strength-head">
      <div>
        <h2 id="strength-title">Application strength</h2>
        <p>How your application looks against the most common refusal reasons, and what would make it stronger.</p>
      </div>
      <button type="button" className={`button ${rating ? 'button-secondary' : 'button-primary'}`} onClick={() => void run()}
        disabled={busy} aria-busy={busy || undefined} data-activity-id="application-strength">
        {busy ? 'Reviewing…' : rating ? 'Review again' : 'Review my application'}
      </button>
    </div>
    {rating && <div className={`strength-rating is-${rating}`} role="status">
      <span className="strength-meter" aria-hidden="true"><i /><i /><i /></span>
      <strong>{LABEL[rating]}</strong>
      <span>{rating === 'strong' ? 'Nothing we check is flagged.' : rating === 'fair' ? 'A few things could raise questions.' : 'Fix the red items in the check first.'}</span>
    </div>}
    {review && <ul className="strength-review">
      {review.split(/\n+|\s+-\s+(?=[A-Z])/).map(line => line.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean).map(line => {
        const tone = /needs work/i.test(line) ? 'weak' : /\bfair\b/i.test(line) ? 'fair' : /\bstrong\b/i.test(line) ? 'strong' : ''
        return <li key={line} className={tone ? `is-${tone}` : undefined}><AssistantText text={line} /></li>
      })}
    </ul>}
    {error && <p className="answer-error" role="alert">{error}</p>}
    {(rating || review) && <p className="strength-note">An automatic review of your answers, not a prediction: only the embassy decides. Not legal or immigration advice.</p>}
  </section>
}
