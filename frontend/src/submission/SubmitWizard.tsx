import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { getApplication, isRecorded, type ApplicationState } from '../application/api'
import ApplicationStrength from '../application/ApplicationStrength'
import CompletenessCheck from '../application/CompletenessCheck'
import DecisionActions from '../dashboard/DecisionActions'
import DuplicateAction from '../dashboard/DuplicateAction'
import { applicationName, DISCLAIMER, useTraveler } from '../dashboard/helpers'
import { Flag, SignedOut } from '../dashboard/shared'
import Feature from '../Feature'
import SubmitYourself from '../tracking/SubmitYourself'
import FormReview from './FormReview'
import PortalGuide from './PortalGuide'
import '../ui.css'
import '../dashboard/dashboard.css'
import './submitWizard.css'

// Where each destination lets a traveler check on an application after handing it in. Embassies don't
// share decisions with apps, so Taasheera points to the official place and the traveler records the outcome.
const STATUS_CHECK: Record<string, { label: string; url: string | null; how: string }> = {
  SCHENGEN: { label: 'VFS Global: track your application', url: 'https://www.vfsglobal.com/en/individuals/track-your-application.html',
    how: 'Use the reference number on the receipt from the visa centre (VFS Global or TLScontact) where you handed it in.' },
  GBR: { label: 'GOV.UK: how long a decision takes', url: 'https://www.gov.uk/visa-processing-times',
    how: 'UK Visas and Immigration emails you about the decision. Keep an eye on the email address you used on the form.' },
  USA: { label: 'US State Department: CEAC visa status check', url: 'https://ceac.state.gov/CEACStatTracker/Status.aspx',
    how: 'Choose "Nonimmigrant Visa" and enter the application ID from your DS-160 confirmation page.' },
  CAN: { label: 'IRCC: check your application status', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/application/check-status.html',
    how: 'Sign in to the IRCC account you applied with; messages and the decision appear there.' },
  JPN: { label: '', url: null,
    how: 'Japanese embassies don\u2019t offer online tracking: the embassy or its agency tells you when to collect your passport.' },
  CHN: { label: 'China consular service: online visa', url: 'https://consular.mfa.gov.cn/VISA/',
    how: 'Use the application number on your receipt from the Chinese Visa Application Service Center.' },
  IND: { label: 'Indian Visa Online', url: 'https://indianvisaonline.gov.in/',
    how: 'Use "Visa enquiry" (or "Check status" for an e-Visa) with your application ID and passport number.' },
  TUR: { label: 'Türkiye e-Visa', url: 'https://www.evisa.gov.tr/en/',
    how: 'The e-Visa usually arrives by email within minutes; you can download it again from the official site.' },
}

const STEPS = [
  { id: 'check', title: 'Check', hint: 'Fix anything we flagged' },
  { id: 'form', title: 'Fill in the form', hint: 'Copy your answers across' },
  { id: 'hand-in', title: 'Hand it in', hint: 'Appointment, then track the decision' },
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
  useEffect(() => { document.title = `${name ?? 'Your application'} | Taasheera` }, [name])
  useEffect(() => { window.scrollTo?.(0, 0) }, [step])

  if (traveler === undefined) return <section className="dash-page container"><p className="dash-status" role="status">Checking your session…</p></section>
  if (traveler === null) return <section className="dash-page container"><SignedOut /></section>
  const back = <Link to={`/dashboard/${applicationId}`} className="dash-back" data-activity-id="application-details">← Back to the application</Link>
  if (application === undefined) return <section className="dash-page container">{back}<p className="dash-status" role="status">Loading…</p></section>
  if (application === null) return <section className="dash-page container">{back}<h1>Application not found</h1></section>
  if (application instanceof Error) return <section className="dash-page container">{back}<p className="dash-status" role="alert">{application.message}</p></section>

  const schengen = application.destination === 'SCHENGEN'
  const recorded = isRecorded(application.status)
  // Once handed in, checking and filling in the form are over: only the hand-in step (status and decision) is shown.
  if (recorded && step !== STEPS.length - 1) setStep(STEPS.length - 1)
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
        <h1 id="wizard-title">{recorded ? `Track ${applicationName(application)}` : `Submit ${applicationName(application)}`}</h1>
      </div>
    </header>

    <ol className="wizard-steps" aria-label="Submission steps">
      {STEPS.map((item, index) => <li key={item.id} className={index < step ? 'is-done' : index === step ? 'is-current' : ''}>
        <button type="button" onClick={() => setStep(index)} aria-current={index === step ? 'step' : undefined}
          disabled={recorded && index < STEPS.length - 1}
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
        <ApplicationStrength applicationId={application.id} />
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
        {recorded
          ? <StepIntro number={3} title={application.status === 'SUBMITTED' ? 'Waiting for the embassy' : 'Decision recorded'}
              body="Your application is with the embassy, so there's nothing left to fill in. Check your status on the official site and record the decision when it arrives." />
          : <StepIntro number={3} title="Hand it in yourself"
              body="Taasheera can't hand in a visa application for you: the embassy needs you there for your fingerprints, signature and fee. Here is exactly what's left, in order." />}
        <ol className="handin-list">
          <li className={recorded ? 'is-done' : ''}>
            <span className="handin-number" aria-hidden="true">{recorded ? '✓' : 'A'}</span>
            <div>
              <h3>Book your appointment and go</h3>
              <p>Book a slot at the embassy or visa centre, save it below so we remind you a week and a day before, and take the checklist with you.</p>
            </div>
          </li>
          <li className={recorded ? 'is-done' : ''}>
            <span className="handin-number" aria-hidden="true">{recorded ? '✓' : 'B'}</span>
            <div>
              <h3>Tell us once you've handed it in</h3>
              <p>Press <strong>I've submitted it</strong> below. We lock your answers so you always have a copy of exactly what the embassy received.</p>
            </div>
          </li>
          <li className={application.status === 'APPROVED' || application.status === 'REFUSED' ? 'is-done' : ''}>
            <span className="handin-number" aria-hidden="true">{application.status === 'APPROVED' || application.status === 'REFUSED' ? '✓' : 'C'}</span>
            <div>
              <h3>Check your status and record the decision</h3>
              <p>{(STATUS_CHECK[application.destination] ?? STATUS_CHECK.SCHENGEN).how}</p>
              {STATUS_CHECK[application.destination]?.url && <a href={STATUS_CHECK[application.destination].url!} target="_blank" rel="noreferrer"
                className="handin-link">{STATUS_CHECK[application.destination].label} ↗</a>}
            </div>
          </li>
        </ol>

        <div className={`wizard-record${application.status === 'REFUSED' ? ' is-refused' : application.status === 'APPROVED' ? ' is-approved' : ''}`}>
          <h3>{application.status === 'APPROVED' ? 'Visa approved: have a great trip!'
            : application.status === 'REFUSED' ? 'Visa refused'
            : recorded ? 'Waiting for the embassy\u2019s decision' : 'Have you handed it in?'}</h3>
          <p>{application.status === 'REFUSED'
            ? 'Read the refusal letter for the reason. You can start a new application with your answers copied across, fix what the embassy flagged and apply again.'
            : application.status === 'APPROVED' ? 'Your answers stay saved, so a future trip starts from them.'
            : recorded ? 'Embassies don\u2019t share decisions with apps, so you\u2019ll hear from them directly. When you do, record it here: it keeps your dashboard and timeline accurate, and if it\u2019s refused we help you reapply.'
            : 'Only press this once the embassy or visa centre has your application. You can undo it if you press it by mistake.'}</p>
          <div className="wizard-record-actions">
            <DecisionActions application={application} onChange={() => setVersion(value => value + 1)} />
            {application.status === 'REFUSED' && <DuplicateAction application={application} />}
          </div>
        </div>

        {!recorded && <Feature name="submission_tracking">
          <SubmitYourself applicationId={application.id} version={`${application.updated_at}-${version}`}
            onChange={() => setVersion(value => value + 1)} />
        </Feature>}
      </>}
    </div>

    <nav className="wizard-nav" aria-label="Step navigation">
      {step > 0 && !recorded ? <button type="button" className="button button-secondary" onClick={previous}>← Back</button> : <span />}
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
