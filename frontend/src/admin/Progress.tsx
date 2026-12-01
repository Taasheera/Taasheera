import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { getProgress, nudge, type NudgeKind, type ProgressPage, type ProgressRow, type Stage } from './progressApi'
import './progress.css'

const STAGE: Record<Stage, string> = {
  answering: 'Answering questions', stopped: 'Stopped by an answer', documents: 'Documents & payment',
  submitted: 'Submitted', approved: 'Approved', refused: 'Refused',
}
const NUDGE: Record<NudgeKind, string> = {
  finish_questions: 'Remind to finish questions', upload_documents: 'Remind to upload documents', offer_help: 'Offer help',
}
const ago = (iso: string) => {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000)
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}
// The fitting reminder for where the traveler is; anyone can be offered help.
const suggested = (row: ProgressRow): NudgeKind => row.stage === 'answering' ? 'finish_questions' : row.stage === 'documents' ? 'upload_documents' : 'offer_help'

// Where every application stands, and a one-click message to help a traveler who's stuck (Sprint 5 demo).
// Counts and stages only: never answers, passport details or file names.
export default function Progress() {
  const [show, setShow] = useState<'active' | 'stuck' | 'all'>('active')
  const [page, setPage] = useState<ProgressPage | Error | null>(null)
  const [sending, setSending] = useState<string | null>(null)
  useEffect(() => { document.title = 'Progress | Taasheera admin' }, [])
  useEffect(() => {
    let active = true
    getProgress(show).then(data => { if (active) setPage(data) })
      .catch(failure => { if (active) setPage(failure instanceof Error ? failure : new Error('Could not load progress.')) })
    return () => { active = false }
  }, [show])

  async function send(row: ProgressRow, kind: NudgeKind) {
    setSending(row.application_id)
    try {
      await nudge(row.application_id, kind)
      toast.success(`Sent to ${row.traveler_name}: they'll see it in their notifications.`)
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : 'Could not send the message.')
    } finally {
      setSending(null)
    }
  }

  return <section className="admin-page progress-page" aria-labelledby="progress-title">
    <h1 id="progress-title">Application progress</h1>
    <p className="progress-lede">Where each traveler is, and who might need a hand. Stuck means no change for 3 days while there's still work to do, or an answer that stops the application.</p>
    {page instanceof Error && <p role="alert" className="progress-error">{page.message}</p>}
    {page && !(page instanceof Error) && <>
      <ul className="progress-counts">
        {(['answering', 'documents', 'submitted', 'approved', 'refused'] as Stage[]).map(stage => <li key={stage}>
          <span>{STAGE[stage]}</span><strong>{page.counts[stage] ?? 0}</strong></li>)}
        <li className="is-stuck"><span>Stuck</span><strong>{page.counts.stuck ?? 0}</strong></li>
      </ul>
      <div className="progress-filters" role="group" aria-label="Show">
        {(['active', 'stuck', 'all'] as const).map(value => <button key={value} type="button"
          className={`button ${show === value ? 'button-primary' : 'button-secondary'}`} aria-pressed={show === value}
          onClick={() => setShow(value)}>{value === 'active' ? 'In progress' : value === 'stuck' ? 'Stuck' : 'All'}</button>)}
      </div>
      {page.rows.length === 0 ? <p className="progress-empty">Nobody here right now.</p> : <div className="progress-table-wrap">
        <table className="progress-table">
          <thead><tr><th>Traveler</th><th>Application</th><th>Stage</th><th>Progress</th><th>Last change</th><th>Help</th></tr></thead>
          <tbody>
            {page.rows.map(row => {
              const percent = row.total ? Math.round(100 * row.answered / row.total) : 0
              return <tr key={row.application_id} className={row.stuck ? 'is-stuck' : undefined}>
                <td><Link to={`/admin/users/${row.traveler_id}`} className="progress-name">{row.traveler_name}</Link>
                  <span className="progress-email">{row.traveler_email}</span></td>
                <td>{row.title}</td>
                <td><span className={`progress-stage is-${row.stage}`}>{STAGE[row.stage]}</span>
                  {row.stuck && <span className="progress-stuck">Stuck</span>}</td>
                <td>
                  <div className="progress-bar" aria-label={`${row.answered} of ${row.total} questions`}><i style={{ inlineSize: `${percent}%` }} /></div>
                  <span className="progress-meta">{row.answered}/{row.total} questions · {row.uploads} docs · {row.paid ? 'Paid' : 'Not paid'}</span>
                </td>
                <td>{ago(row.updated_at)}</td>
                <td>{['answering', 'stopped', 'documents'].includes(row.stage) && <div className="progress-help">
                  <button type="button" className="button button-primary progress-nudge" disabled={sending === row.application_id}
                    onClick={() => void send(row, suggested(row))}>{NUDGE[suggested(row)]}</button>
                  {suggested(row) !== 'offer_help' && <button type="button" className="button button-secondary progress-nudge"
                    disabled={sending === row.application_id} onClick={() => void send(row, 'offer_help')}>{NUDGE.offer_help}</button>}
                </div>}</td>
              </tr>
            })}
          </tbody>
        </table>
      </div>}
    </>}
    {page === null && <p role="status">Loading…</p>}
  </section>
}
