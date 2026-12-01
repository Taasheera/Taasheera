import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { getApplication, isRecorded, type ApplicationState } from '../application/api'
import CompletenessCheck from '../application/CompletenessCheck'
import DecisionActions from '../dashboard/DecisionActions'
import { applicationName, DISCLAIMER, useTraveler } from '../dashboard/helpers'
import { Flag, SignedOut } from '../dashboard/shared'
import Feature from '../Feature'
import SubmitYourself from '../tracking/SubmitYourself'
import FormReview from './FormReview'
import PortalGuide from './PortalGuide'
import '../ui.css'
import '../dashboard/dashboard.css'
import './submitWizard.css'

const STEPS = [
  { id: 'check', title: 'Check', hint: 'Fix anything we flagged' },
  { id: 'form', title: 'Fill in the form', hint: 'Copy your answers across' },
  { id: 'hand-in', title: 'Hand it in', hint: 'Appointment and what to bring' },
] as const

// One guided path from "my answers are done" to "it's with the embassy" (Sprint 5 demo polish):
// three steps, one on screen at a time, so the traveler always knows what to do next.
// Nothing is sent to an embassy from here: the traveler submits on the official site themselves.
export default function SubmitWizard() {
  const { applicationId = '' } = useParams()
  return <Wizard key={applicationId} applicationId={applicationId} />
}

function Wizard({ applicationId }: { applicationId: string }) {
  const traveler = useTraveler()
  const navigate = useNavigate()
  const [application, setApplication] = useState<ApplicationState | null | undefined | Error>(undefined)
  const [step, setStep] = useState(0)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!traveler) return
    let active = true
    getApplication(applicationId)
      .then(loaded => { if (active) setApplication(loaded) })
      .catch(() => { if (active) setApplication(new Error('Could not load this application.')) })
    return () => { active = false }
  }, [traveler, applicationId, version])

  const name = application && !(application instanceof Error) ? applicationName(application) : null
  useEffect(() => { document.title = `Submit ${name ?? 'your application'} | Taasheera` }, [name])
  useEffect(() => { window.scrollTo?.(0, 0) }, [step])

  if (traveler === undefined) return <section className="dash-page container"><p className="dash-status" role="status">Checking your session…</p></section>
  if (traveler === null) return <section className="dash-page container"><SignedOut /></section>
  const back = <Link to={`/dashboard/${applicationId}`} className="dash-back" data-activity-id="application-details">← Back to the application</Link>
  if (application === undefined) return <section className="dash-page container">{back}<p className="dash-status" role="status">Loading…</p></section>
  if (application === null) return <section className="dash-page container">{back}<h1>Application not found</h1></section>
  if (application instanceof Error) return <section className="dash-page container">{back}<p className="dash-status" role="alert">{application.message}</p></section>

  const schengen = application.destination === 'SCHENGEN'
  const recorded = isRecorded(application.status)
  const answersDone = application.status !== 'DRAFT' && application.status !== 'INELIGIBLE'
  const current = STEPS[step]
  const next = () => setStep(value => Math.min(STEPS.length - 1, value + 1))
  const previous = () => setStep(value => Math.max(0, value - 1))

  return <section className="dash-page container submit-wizard" aria-labelledby="wizard-title">
    {back}
    <header className="wizard-head">
      <Flag destination={application.destination} />
      <div>
        <p className="eyebrow">Guided submission</p>
        <h1 id="wizard-title">Submit {applicationName(application)}</h1>
      </div>
    </header>

    <ol className="wizard-steps" aria-label="Submission steps">
      {STEPS.map((item, index) => <li key={item.id} className={index < step ? 'is-done' : index === step ? 'is-current' : ''}>
        <button type="button" onClick={() => setStep(index)} aria-current={index === step ? 'step' : undefined}
          data-activity-id={`wizard-step-${item.id}`}>
          <span className="wizard-step-number" aria-hidden="true">{index < step ? '✓' : index + 1}</span>
          <span className="wizard-step-text"><strong>{item.title}</strong><span>{item.hint}</span></span>
        </button>
      </li>)}
    </ol>

    {!answersDone && <div className="wizard-callout wizard-callout--danger" role="alert">
      <strong>Some questions are still unanswered.</strong> Finish them first, then come back here.
      <Link to={`/apply/${application.id}`} className="button button-primary">Finish the questions</Link>
    </div>}

    <div className="wizard-panel">
      {current.id === 'check' && <>
        <StepIntro number={1} title="Check everything matches"
          body="We compare your answers with your passport and uploaded documents. Red items must be fixed; amber ones are worth a second look before you submit." />
        <CompletenessCheck key={`${application.updated_at}-${version}`} applicationId={application.id} autoRun
          fixQuestion={() => navigate(`/apply/${application.id}`)}
          fixDocument={() => navigate(`/apply/${application.id}`)} />
      </>}

      {current.id === 'form' && <>
        {schengen
          ? <>
              <StepIntro number={2} title="Review and download your official form"
                body="We filled the official Schengen application form from your answers. Check each field against your passport, confirm, and download it. You sign it yourself." />
              <Feature name="embassy_pdf" fallback={<p className="dash-status">The official form review isn't available right now.</p>}>
                <FormReview key={application.updated_at} applicationId={application.id} focused={false} />
              </Feature>
            </>
          : <>
              <StepIntro number={2} title="Fill in the official online form"
                body="Open the official site in a new tab, then go through it page by page here. Every answer you already gave us is ready to copy." />
              <PortalGuide key={application.updated_at} applicationId={application.id} stepper />
            </>}
      </>}

      {current.id === 'hand-in' && <>
        <StepIntro number={3} title="Hand it in and record it"
          body="Book your appointment, bring the checklist below, and tell us once you've submitted so we can track the decision with you." />
        {!recorded && <Feature name="submission_tracking">
          <SubmitYourself applicationId={application.id} version={`${application.updated_at}-${version}`}
            onChange={() => setVersion(value => value + 1)} />
        </Feature>}
        <div className="wizard-record">
          <h3>{recorded ? 'Recorded' : 'Submitted it?'}</h3>
          <p>{recorded ? 'You recorded this application as submitted. Record the embassy’s decision when it arrives.'
            : 'Once the embassy or official site confirms your submission, record it here. This locks your answers so they stay as you sent them.'}</p>
          <div className="wizard-record-actions">
            <DecisionActions application={application} onChange={() => setVersion(value => value + 1)} />
          </div>
        </div>
      </>}
    </div>

    <nav className="wizard-nav" aria-label="Step navigation">
      {step > 0 ? <button type="button" className="button button-secondary" onClick={previous}>← Back</button> : <span />}
      {step < STEPS.length - 1
        ? <button type="button" className="button button-primary" onClick={next} data-activity-id="wizard-next">
            Next: {STEPS[step + 1].title} →</button>
        : <Link to={`/dashboard/${application.id}`} className="button button-primary">Done</Link>}
    </nav>
    <p className="dash-disclaimer">{DISCLAIMER}</p>
  </section>
}

function StepIntro({ number, title, body }: { number: number; title: string; body: string }) {
  return <div className="wizard-intro">
    <p className="eyebrow">Step {number} of {STEPS.length}</p>
    <h2>{title}</h2>
    <p>{body}</p>
  </div>
}
