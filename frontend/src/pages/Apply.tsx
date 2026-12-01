import AssistantText from '../assistant/AssistantText'
import VoiceMessage from '../assistant/VoiceMessage'
import PaymentStep from '../payments/PaymentStep'
import { getPaymentState } from '../payments/api'
import { useFeature } from '../features'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { restoreSession, type Traveler } from '../auth'
import { askAssistant, getHistory, type ChatTurn, type Proposal } from '../assistant/api'
import { OPEN_ASSISTANT_EVENT } from '../assistant/openAssistant'
import ProposalCard from '../assistant/ProposalCard'
import AnswerInput from '../application/AnswerInput'
import ApplicationsSidebar from '../application/ApplicationsSidebar'
import CompletenessCheck from '../application/CompletenessCheck'
import DocumentChecklist from '../documents/DocumentChecklist'
import Feature from '../Feature'
import StartChat from '../application/StartChat'
import SuggestedAnswer from '../application/SuggestedAnswer'
import BookingUpload from '../application/BookingUpload'
import TalkToPerson from '../support/TalkToPerson'
import {
  getApplication, isRecorded, listApplications, saveAnswer,
  type AnswerInput as Answer, type ApplicationState, type ApplicationSummary,
} from '../application/api'
import { formatAnswer, formatDate, returnedPassport, sourceLabel, travellers } from '../application/format'
import { signInPath } from '../paths'
import { ArrowIcon } from '../icons'
import '../ui.css'
import '../assistant/assistant.css'
import './passport.css'
import './apply.css'

const DISCLAIMER = 'Taasheera helps prepare applications and does not give legal or immigration advice. Nothing is submitted to an embassy from this page.'

function useTraveler() {
  const [traveler, setTraveler] = useState<Traveler | null | undefined>()
  useEffect(() => {
    let active = true
    restoreSession().then(profile => { if (active) setTraveler(profile) })
      .catch(() => { if (active) setTraveler(null) })
    return () => { active = false }
  }, [])
  return traveler
}

// The application workspace: every application in a sidebar (US 12), and beside it either the
// opening questions for a new one (/apply, US 4) or the guided chat for one application (/apply/:id).
export default function Apply() {
  const { applicationId } = useParams()
  const traveler = useTraveler()
  const [applications, setApplications] = useState<ApplicationSummary[] | null>(null)

  useEffect(() => {
    if (!traveler) return
    let active = true
    // The chat may have loaded its application first; keep that fresher copy.
    listApplications().then(found => { if (active) setApplications(current => merge(found, current ?? [])) })
      .catch(() => { if (active) setApplications(current => current ?? []) })
    return () => { active = false }
  }, [traveler])

  // Every answer returns the application's new state, which includes its summary, so the
  // sidebar updates from that instead of asking the server for the whole list again.
  const update = useCallback((state: ApplicationState) => {
    setApplications(current => merge(current ?? [], [state]))
  }, [])

  if (traveler === undefined) return <section className="apply-page container"><p className="apply-status" role="status">Checking your session…</p></section>
  if (traveler === null) return <section className="apply-page container"><SignedOut /></section>
  return <div className={`workspace container${applicationId ? ' is-guided' : ''}`}>
    <ApplicationsSidebar applications={applications} currentId={applicationId} />
    <div className="workspace-main">
      {applicationId
        ? <ApplicationChat key={applicationId} applicationId={applicationId} onChange={update} />
        : <StartChat onStarted={update} />}
      <p className="passport-disclaimer">{DISCLAIMER}</p>
    </div>
  </div>
}

// Combine two lists of summaries; for the same application, the one in `newer` wins.
function merge(older: ApplicationSummary[], newer: ApplicationSummary[]): ApplicationSummary[] {
  const byId = new Map(older.map(application => [application.id, application]))
  for (const application of newer) byId.set(application.id, application)
  // An archived one opened from a link stays off the sidebar, as it is on the dashboard.
  return [...byId.values()].filter(application => !application.archived_at).sort((a, b) => b.updated_at.localeCompare(a.updated_at))
}

function SignedOut() {
  return <p className="apply-status">Please <Link to={signInPath}>sign in</Link> to start an application.</p>
}

// An assistant reply may carry an action for the traveler to confirm (US 110).
type Aside = ChatTurn & { proposal?: Proposal | null }

type ChatProps = { applicationId: string; onChange: (state: ApplicationState) => void }

function ApplicationChat({ applicationId, onChange }: ChatProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const [application, setApplication] = useState<ApplicationState | null | undefined>()
  const [editing, setEditing] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [handoffError, setHandoffError] = useState('')
  const [message, setMessage] = useState('')
  const [asides, setAsides] = useState<Aside[]>([])
  const [draft, setDraft] = useState('')
  const [asking, setAsking] = useState(false)
  const [askError, setAskError] = useState('')
  const [talking, setTalking] = useState(false)
  // Counts document uploads/deletions on this page, so the check below can run again.
  const [documentChanges, setDocumentChanges] = useState(0)
  const [documentTarget, setDocumentTarget] = useState<string | null>(null)
  // Payment comes after the questions and before the documents (simulated for now). null: not known yet.
  const paymentsOn = useFeature('payments')
  const [paid, setPaid] = useState<boolean | null>(null)
  const [paymentCheck, setPaymentCheck] = useState(0)
  useEffect(() => {
    if (!paymentsOn) return
    let active = true
    getPaymentState(applicationId).then(state => { if (active) setPaid(state.payments.length > 0) })
      .catch(() => { if (active) setPaid(true) })
    return () => { active = false }
  }, [applicationId, paymentsOn, paymentCheck])
  const unlocked = paymentsOn === false || paid === true
  const current = useRef<HTMLElement>(null)
  const askBox = useRef<HTMLTextAreaElement>(null)
  const upload = returnedPassport(location.search)

  // This page's assistant is the ask box under the questions, so the navigation panel's
  // Assistant button (US 15) brings the traveler there instead of opening a side panel.
  useEffect(() => {
    const goToAskBox = () => {
      askBox.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
      askBox.current?.focus()
    }
    window.addEventListener(OPEN_ASSISTANT_EVENT, goToAskBox)
    return () => window.removeEventListener(OPEN_ASSISTANT_EVENT, goToAskBox)
  }, [])

  useEffect(() => { document.title = 'Your application | Taasheera' }, [])

  // Load the application. Coming back from the passport page with ?passport=<upload>,
  // that confirmed passport answers the passport question, then the link is tidied away.
  useEffect(() => {
    let active = true
    getApplication(applicationId).then(async state => {
      if (!active) return
      if (state && upload && state.current?.type === 'passport') {
        try {
          state = await saveAnswer(applicationId, state.current.id, { passport_upload_id: upload })
        } catch (error) {
          if (active) setHandoffError(error instanceof Error ? error.message : 'Could not use that passport.')
        }
      }
      if (!active) return
      setApplication(state)
      if (state) {
        onChange(state)
        // The conversation from earlier visits (US 111) picks up where the traveler is now.
        getHistory(applicationId).then(turns => {
          if (active && turns.length) setAsides(current => [...turns, ...current])
        }).catch(() => { /* No history is just a fresh chat. */ })
      }
      if (upload) navigate(location.pathname, { replace: true })
    }).catch(error => {
      if (active) setMessage(error instanceof Error ? error.message : 'Could not load your application.')
    })
    return () => { active = false }
    // Runs once per application: the upload id is consumed by the first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applicationId])

  const currentId = application?.current?.id
  const assistantLog = useRef<HTMLOListElement>(null)
  useEffect(() => { current.current?.scrollIntoView?.({ block: 'nearest' }) }, [currentId])
  useEffect(() => {
    const log = assistantLog.current
    if (log) log.scrollTop = log.scrollHeight
  }, [asides.length])

  // After a booking upload: the server may now suggest the current answer from it.
  async function reloadAfterUpload() {
    const state = await getApplication(applicationId)
    if (!state) return false
    setApplication(state)
    onChange(state)
    return Boolean(state.current?.suggestion)
  }

  async function answer(questionId: string, input: Answer) {
    const state = await saveAnswer(applicationId, questionId, input)
    setApplication(state)
    onChange(state)
    setEditing(null)
    setHandoffError('')
    setNotice(state.cleared.length
      ? `Because of that change, ${state.cleared.length === 1 ? 'one later answer no longer fits' : `${state.cleared.length} later answers no longer fit`}. I'll ask again below.`
      : '')
  }

  async function ask(event?: { preventDefault(): void }, explanation?: string) {
    event?.preventDefault()
    const question = (explanation ?? draft).trim()
    if (!question || asking || !application) return
    const history = asides.map(({ role, content }) => ({ role, content }))
    if (!explanation) setDraft('')
    setAskError('')
    setAsking(true)
    setAsides(turns => [...turns, { role: 'user', content: question }])
    try {
      const reply = await askAssistant(question, 'application', history, applicationId)
      setAsides(turns => [...turns, { role: 'assistant', content: reply.reply, proposal: reply.proposal }])
    } catch (error) {
      setAsides(turns => turns.slice(0, -1))
      if (!explanation) setDraft(question)
      setAskError(error instanceof Error ? error.message : 'The assistant could not answer. Please try again.')
    } finally {
      setAsking(false)
    }
  }
  // The assistant offered to take the traveler to a question: open an answered one for changing.
  function goTo(questionId: string) {
    if (!application?.answers.some(saved => saved.question.id === questionId)) {
      current.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
      current.current?.focus({ preventScroll: true })
      return
    }
    setEditing(questionId)
    document.getElementById(`answer-${questionId}`)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  }
  const askOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) void ask(event)
  }

  if (application === null) {
    return <p className="apply-status">This application could not be found in your account. <Link to="/apply">Start a new one</Link>.</p>
  }
  if (!application) {
    return message ? <p className="passport-message" role="alert">{message}</p>
      : <p className="apply-status" role="status">Loading your application…</p>
  }
  // Archived applications are read-only (US 79); restoring happens on the dashboard.
  if (application.archived_at) {
    return <p className="apply-status">This application is archived, so its answers can't be changed.{' '}
      <Link to={`/dashboard/${application.id}`} data-activity-id="application-details">See it and restore it</Link>.</p>
  }

  // Recorded as submitted (US 55): the answers are what the embassy received, so they stay as they are.
  if (isRecorded(application.status)) {
    return <p className="apply-status">You recorded this application as submitted, so its answers can't be changed.{' '}
      <Link to={`/dashboard/${application.id}`} data-activity-id="application-details">See it and its decision</Link>.</p>
  }

  const { progress } = application
  const done = application.status === 'ANSWERS_COMPLETE'
  const assistantTurns = asides.map((turn, index) => <li key={index} className={`bubble bubble-${turn.role === 'user' ? 'user' : 'assistant'} bubble-aside`}>
      <span className="bubble-label">{turn.role === 'user' ? 'You asked' : 'Assistant'}</span>
      {turn.role === 'assistant' ? <AssistantText text={turn.content} /> : turn.content}
      {turn.proposal && <ProposalCard proposal={turn.proposal} onGoTo={goTo}
        onConfirm={() => answer(turn.proposal!.question_id!, { value: turn.proposal!.value! })} />}
    </li>)

  const trip = [application.place, application.trip_date && `arriving ${formatDate(application.trip_date)}`]
    .filter(Boolean).join(' · ')
  return <section className="guided-application" aria-labelledby="chat-heading">
    <header className="chat-header">
      <p className="badge">{done ? 'All questions answered' : `Step ${progress.step_number} of ${progress.step_count}`}</p>
      <div className="guided-heading">
        <Link className="guided-back button button-secondary" aria-label="Back to applications" to="/dashboard" data-activity-id="dashboard-link"><ArrowIcon /></Link>
        <h1 id="chat-heading">{application.title}</h1>
      </div>
      {trip && <p className="chat-lede">{trip}</p>}
      <ol className="chat-steps" aria-label="Steps">
        {application.steps.map((step, index) => {
          const state = done || index + 1 < progress.step_number ? 'is-done' : index + 1 === progress.step_number ? 'is-current' : ''
          return <li key={step.id} className={state || undefined} aria-current={state === 'is-current' ? 'step' : undefined}>
            {step.title}
          </li>
        })}
      </ol>
      <div className="chat-progress">
        <progress className="question-progress" value={progress.answered} max={progress.total} aria-label="Questions answered" />
        <span>{progress.answered} of {progress.total} questions answered</span>
      </div>
    </header>

    <div className="guided-content chat-log">
      <aside className="guided-assistant" aria-labelledby="guided-assistant-title">
        <header>
          <h2 id="guided-assistant-title"><span className="guided-assistant-mark" aria-hidden="true">✦</span> Ask Taasheera</h2>
          <p>Stuck on a question? Ask in your own words: type it or send a voice message. Your place is kept.</p>
        </header>
        <ol className="guided-assistant-log" ref={assistantLog} aria-live="polite">
          {assistantTurns}
        </ol>
        {asides.length === 0 && application.current && <div className="guided-assistant-starters" aria-label="Suggested questions">
          {[
            { label: 'Explain this question', question: `Explain this question in plain language without answering it for me: ${application.current.prompt}${application.current.help ? ` ${application.current.help}` : ''}` },
            { label: 'Why does the embassy ask this?', question: `Why does the embassy ask this question, and what are they checking? ${application.current.prompt}` },
            { label: 'What documents will I need?', question: 'Which supporting documents will I need for this application?' },
          ].map(starter => <button key={starter.label} type="button" className="guided-assistant-starter" disabled={asking}
            onClick={() => void ask(undefined, starter.question.slice(0, 1000))} data-activity-id="assistant-starter">{starter.label}</button>)}
        </div>}
        {asking && <p className="guided-assistant-thinking" role="status"><span aria-hidden="true" />Thinking…</p>}
        <p className="guided-assistant-notice">Not legal or immigration advice.</p>
        {talking ? <TalkToPerson applicationId={application.id} onClose={() => setTalking(false)} /> : <>
        <form className="chat-ask" onSubmit={ask}>
          <label htmlFor="chat-ask-input" className="visually-hidden">Ask the assistant</label>
          <VoiceMessage disabled={asking} onSend={text => void ask(undefined, text)}>
            <div className="answer-row">
              <textarea ref={askBox} id="chat-ask-input" rows={1} maxLength={1000} value={draft} placeholder="Ask about this question…"
                onChange={event => setDraft(event.target.value)} onKeyDown={askOnEnter} />
              <button type="submit" className="button button-primary assistant-icon-button" disabled={asking || !draft.trim()}
                aria-busy={asking || undefined} data-activity-id="application-ask"><ArrowIcon /><span className="visually-hidden">{asking ? 'Asking…' : 'Ask'}</span></button>
            </div>
          </VoiceMessage>
          {askError && <p className="answer-error" role="alert">{askError}</p>}
        </form>
        <Feature name="support_tools">
          <button type="button" className="assistant-escalate" onClick={() => setTalking(true)}>Talk to a person</button>
        </Feature>
        </>}
      </aside>
      <div className="guided-questions">
        {application.current && <section ref={current} className="current-question-card" id="current-question" tabIndex={-1}>
            <header>
              <p className="eyebrow">Question {progress.answered + 1} of {progress.total}</p>
              <h2>{application.current.prompt}</h2>
              {application.current.help && <span className="bubble-help">{application.current.help}</span>}
              <button type="button" className="chat-explain" disabled={asking} onClick={() => {
                const { prompt, help } = application.current!
                void ask(undefined, `Explain this question in plain language without answering it for me: ${prompt}${help ? ` ${help}` : ''}`.slice(0, 1000))
              }}>Explain this question</button>
            </header>
            <div className="chat-answer">
              {handoffError && <p className="answer-error" role="alert">{handoffError}</p>}
              {!application.current.suggestion && application.current.upload_hint &&
                <BookingUpload key={`${application.current.id}-upload`} applicationId={applicationId}
                  hint={application.current.upload_hint} onUploaded={reloadAfterUpload} />}
              {application.current.suggestion
                ? <SuggestedAnswer key={application.current.id}
                    question={{ ...application.current, suggestion: application.current.suggestion }}
                    applicationId={applicationId} onAnswer={input => answer(application.current!.id, input)} />
                : <AnswerInput key={application.current.id} question={application.current} applicationId={applicationId}
                    onAnswer={input => answer(application.current!.id, input)} />}
            </div>
        </section>}
        <ol className="guided-answers" aria-label="Application conversation" aria-live="polite">
          {/* The opening steps (US 4) chose this question file, so they can't change here: a new
              destination or visa means a new application. */}
          <li className="bubble bubble-assistant">Where are you travelling to?</li>
          <li className="bubble bubble-user chat-reply chat-fixed">{application.destination_label}</li>
          <li className="bubble bubble-assistant">Which visa do you need?</li>
          <li className="bubble bubble-user chat-reply chat-fixed">{application.visa_label}</li>
          <li className="bubble bubble-assistant">Are you applying just for yourself, or travelling with family or a group?</li>
          <li className="bubble bubble-user chat-reply chat-fixed">{travellers(application.group_size)}</li>
          <li className="bubble bubble-assistant">Great. Now the embassy's questions, one at a time. Your answers are saved as you go.</li>
          {application.answers.map(saved => <li key={saved.question.id} id={`answer-${saved.question.id}`} className="chat-turn">
            <ol className="chat-turn-inner">
              <li className="bubble bubble-assistant">{saved.question.prompt}</li>
              {editing === saved.question.id
                ? <li className="chat-answer"><AnswerInput question={saved.question} applicationId={applicationId}
                    initial={saved.value} onAnswer={input => answer(saved.question.id, input)} onCancel={() => setEditing(null)} /></li>
                : <li className="bubble bubble-user chat-reply">
                    <span>{formatAnswer(saved.question, saved.value)}</span>
                    {sourceLabel(saved.source) && <span className="reply-source">{sourceLabel(saved.source)}</span>}
                    <button type="button" className="reply-change" onClick={() => setEditing(saved.question.id)}
                      aria-label={`Change your answer to: ${saved.question.prompt}`} data-activity-id="application-change">Change</button>
                  </li>}
            </ol>
          </li>)}
          {notice && <li className="bubble bubble-assistant bubble-notice">{notice}</li>}
          {application.stopped && <li className="bubble bubble-assistant bubble-stop" role="status">
            {application.stopped} If that's not right, change your answer above.
          </li>}
          {done && <li ref={element => { current.current = element }} className="bubble bubble-assistant bubble-done" role="status">
            That's every question for now. Your answers are saved, and you can still change any of them above.
            Next, upload the documents the embassy asks for below, and we'll check them against these answers.
          </li>}
        </ol>
      </div>
    </div>

    {/* The checklist follows the answers, so it appears once every question is answered (CMPS271-29). */}
    {done && !application.stopped && paymentsOn && paid === false && <div className="chat-payment">
      <PaymentStep applicationId={applicationId} onPaid={() => setPaymentCheck(count => count + 1)} />
    </div>}

    {(done || documentTarget) && !application.stopped && unlocked && <Feature name="supporting_documents">
      <div className="chat-documents">
        <DocumentChecklist applicationId={applicationId} version={application.updated_at} focusRequirement={documentTarget}
          onChange={() => setDocumentChanges(count => count + 1)} />
      </div>
    </Feature>}

    {(!done || unlocked) && <CompletenessCheck key={application.updated_at} applicationId={applicationId}
      documents={documentChanges} uploadLinks={done} fixQuestion={goTo}
      fixDocument={id => {
        const heading = document.getElementById(`doc-${id}`)
        if (heading) { heading.scrollIntoView?.({ block: 'center' }); heading.focus() }
        else setDocumentTarget(id)
      }} />}

    {done && unlocked && <div className="apply-next">
      <div>
        <h2>Ready for the official form?</h2>
        <p>We'll walk you through it step by step: check, fill in the form, then hand it in.</p>
      </div>
      <Link to={`/dashboard/${applicationId}/submit`} className="button button-primary"
        data-activity-id="application-portal-guide">Start guided submission →</Link>
    </div>}
  </section>
}
