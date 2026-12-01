import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { checkApplication, type CheckIssue, type CheckReport } from './api'
import './completeness.css'

type Group = { id: string; tone: 'danger' | 'warn'; title: string; note: string; issues: CheckIssue[] }

// A document that disagrees with the passport (the cross-check) is shown in red with the blocking
// items: an embassy expects every document to match the passport exactly, so the traveler must fix it.
function grouped(issues: CheckIssue[]): Group[] {
  const blocking = issues.filter(issue => issue.severity === 'blocking')
  const mismatches = issues.filter(issue => issue.severity !== 'blocking' && issue.kind === 'inconsistent' && issue.document_id)
  const rest = issues.filter(issue => !blocking.includes(issue) && !mismatches.includes(issue))
  return [
    { id: 'blocking', tone: 'danger' as const, title: 'Must fix before you submit', note: 'These stop the application from being complete.', issues: blocking },
    { id: 'mismatch', tone: 'danger' as const, title: 'Your documents don’t match your passport', note: 'Embassies refuse applications whose documents disagree with the passport. Fix the document or re-upload a corrected one.', issues: mismatches },
    { id: 'review', tone: 'warn' as const, title: 'Worth a second look', note: 'Not blocking, but check these before you submit.', issues: rest },
  ].filter(group => group.issues.length > 0)
}

const TAG: Record<CheckIssue['kind'], string> = {
  missing: 'Missing', ineligible: 'Not eligible', inconsistent: 'Mismatch', risk: 'Refusal risk',
}

// The completeness check before submission (US 13). The server decides what is missing or
// inconsistent; the buttons bring the traveler back to the relevant question or document.
// The page keys it by the application's last update, so an old report never sits next to new answers.
// `documents` changes after each document upload or deletion: a report already on screen is re-run.
// With `uploadLinks`, each missing document links to its row in the checklist on the same page.
// With `autoRun`, it checks as soon as it appears (the guided submission's first step).
export default function CompletenessCheck({ applicationId, documents = 0, uploadLinks = false, autoRun = false, fixQuestion, fixDocument }:
  { applicationId: string; documents?: number; uploadLinks?: boolean; autoRun?: boolean; fixQuestion?: (id: string) => void;
    fixDocument?: (id: string) => void }) {
  const [report, setReport] = useState<CheckReport | null>(null)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const shown = useRef(false)
  useEffect(() => { shown.current = report !== null }, [report])
  useEffect(() => {
    if ((documents > 0 && shown.current) || (autoRun && !shown.current)) void run()
    // run is recreated each render; only a documents change should re-run the check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documents])

  async function run() {
    setChecking(true)
    setError('')
    try {
      setReport(await checkApplication(applicationId))
    } catch (failure) {
      setReport(null)
      setError(failure instanceof Error ? failure.message : 'Could not check your application.')
    } finally {
      setChecking(false)
    }
  }

  const groups = report ? grouped(report.issues) : []
  const red = groups.filter(group => group.tone === 'danger').reduce((sum, group) => sum + group.issues.length, 0)
  const amber = groups.filter(group => group.tone === 'warn').reduce((sum, group) => sum + group.issues.length, 0)
  const score = report?.readiness_score
  const verdict = !report ? null
    : !report.ready ? { tone: 'danger', text: `${red} ${red === 1 ? 'thing needs' : 'things need'} fixing before you can submit.` }
    : red ? { tone: 'danger', text: `Nothing is missing, but ${red} ${red === 1 ? 'document doesn’t' : 'documents don’t'} match your passport. Fix ${red === 1 ? 'it' : 'them'} before you submit.` }
    : amber ? { tone: 'warn', text: 'Nothing is missing. Have a quick look at the points below first.' }
    : { tone: 'ok', text: 'Everything is in place. Your application is ready for the official form.' }

  return <section className="completeness" aria-labelledby="completeness-heading">
    <div className="completeness-head">
      <div>
        <h2 id="completeness-heading">Check before you submit</h2>
        {!report && !checking && <p className="completeness-lede">We compare your answers, passport and documents and list anything to fix.</p>}
      </div>
      <button type="button" className={`button ${report ? 'button-secondary' : 'button-primary'}`} onClick={run} disabled={checking}
        aria-busy={checking || undefined} data-activity-id="application-check">
        {checking ? 'Checking…' : report ? 'Check again' : 'Check my application'}
      </button>
    </div>
    {error && <p className="answer-error" role="alert">{error}</p>}
    {report && verdict && <div role="status" className="completeness-body">
      <div className={`completeness-summary is-${verdict.tone}`}>
        {score !== undefined && <div className="completeness-score" style={{ '--score': `${score}%` } as React.CSSProperties}>
          <span>{score}%</span>
        </div>}
        <div className="completeness-summary-text">
          <p className="completeness-verdict">{verdict.text}</p>
          {report.readiness_reason && <p className="completeness-reason">{report.readiness_reason}</p>}
          <div className="completeness-counts">
            {red > 0 && <span className="completeness-count is-danger">{red} to fix</span>}
            {amber > 0 && <span className="completeness-count is-warn">{amber} to review</span>}
            {red + amber === 0 && <span className="completeness-count is-ok">No problems found</span>}
          </div>
        </div>
      </div>

      {groups.map(group => <div key={group.id} className={`completeness-group is-${group.tone}`}>
        <h3>{group.title}</h3>
        <p className="completeness-group-note">{group.note}</p>
        <ul className="completeness-issues">
          {group.issues.map((issue, index) => <li key={`${issue.question_id}-${issue.document_id}-${index}`} className={`completeness-issue is-${group.tone}`}>
            <span className="completeness-tag">{group.id === 'mismatch' ? 'Fix this' : TAG[issue.kind]}</span>
            <p className="completeness-message">{issue.message}</p>
            <div className="completeness-actions">
              {issue.question_id && fixQuestion &&
                <button type="button" className="button button-secondary completeness-action" onClick={() => fixQuestion(issue.question_id!)}>Go to question</button>}
              {issue.document_id && fixDocument &&
                <button type="button" className={`button ${group.tone === 'danger' ? 'button-primary' : 'button-secondary'} completeness-action`} onClick={() => fixDocument(issue.document_id!)}>Fix the document</button>}
              {!issue.document_id && !issue.link && uploadLinks && issue.kind === 'missing' && issue.question_id === null &&
                <a href="#docs-title" className="button button-secondary completeness-action">Upload</a>}
              {issue.link?.startsWith('/') &&
                <Link to={issue.link} className="button button-secondary completeness-action">Update</Link>}
              {issue.source?.startsWith('https://') &&
                <a href={issue.source} className="completeness-source" target="_blank" rel="noopener noreferrer">Official rule</a>}
            </div>
          </li>)}
        </ul>
      </div>)}
    </div>}
  </section>
}
