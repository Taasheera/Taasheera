import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router'
import {
  checkDocumentFile, checkPhoto, deleteDocument, DOCUMENT_TYPES, downloadPacket, formatSize, getChecklist, openDocument, replaceDocument,
  uploadDocument, type Checklist, type PhotoReport, type Requirement, type UploadedDocument,
} from './api'
import CrossCheckPanel from './CrossCheckPanel'
import Feature from '../Feature'
import { toast } from 'sonner'
import './documents.css'

// The supporting documents an application needs (CMPS271-29): a checklist the answers decide,
// with upload, replace and delete for each file. `version` reloads it when the answers change, and
// `onChange` tells the page after an upload, replacement or deletion (the questions page re-runs its check).
export default function DocumentChecklist({ applicationId, version, onChange, focusRequirement }:
  { applicationId: string; version?: string; onChange?: () => void; focusRequirement?: string | null }) {
  const [checklist, setChecklist] = useState<Checklist | Error | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getChecklist(applicationId)
      .then(result => { if (active) setChecklist(result) })
      .catch(failure => { if (active) setChecklist(failure instanceof Error ? failure : new Error('Could not load your documents.')) })
    return () => { active = false }
  }, [applicationId, version, attempt])

  useEffect(() => {
    if (!focusRequirement || !checklist || checklist instanceof Error) return
    const heading = document.getElementById(`doc-${focusRequirement}`)
    heading?.scrollIntoView?.({ block: 'center' })
    heading?.focus()
  }, [checklist, focusRequirement])

  const reload = () => {
    setAttempt(count => count + 1)
    onChange?.()
  }

  if (checklist === null) return <section className="docs" aria-labelledby="docs-title">
    <h2 id="docs-title">Supporting documents</h2>
    <p className="dash-status" role="status">Loading your documents…</p>
  </section>
  if (checklist instanceof Error) return <section className="docs" aria-labelledby="docs-title">
    <h2 id="docs-title">Supporting documents</h2>
    <div className="dash-status" role="alert">
      <p>{checklist.message}</p>
      <button type="button" className="button button-secondary dash-small" onClick={reload}>Try again</button>
    </div>
  </section>

  const required = checklist.requirements.filter(requirement => requirement.required)
  const done = required.filter(requirement => requirement.documents.length > 0).length
  return <section className="docs" aria-labelledby="docs-title">
    <div className="docs-head">
      <div>
        <h2 id="docs-title">Supporting documents</h2>
        <p className="docs-lede">What the embassy asks for with this visa, based on your answers. PDF, JPEG, PNG or WebP, up to 10 MB each.</p>
      </div>
      {!checklist.read_only && <Feature name="document_vault">
        <Link to={`/documents?application=${applicationId}`} className="button button-secondary dash-small">
          Use a file you've already uploaded
        </Link>
      </Feature>}
    </div>
    {checklist.read_only && <p className="docs-note">This application is archived. Restore it to change its documents.</p>}
    <div className="docs-layout">
      <div>
        <div className="docs-list-heading">
          <h3>Checklist</h3>
          <span>{done} of {required.length} required</span>
        </div>
        {checklist.requirements.length === 0 && <p className="docs-note">
          The list depends on your answers, so it fills in as you answer the questions. Your passport is read
          separately, on the passport step.</p>}
        <ul className="docs-list">
          {checklist.requirements.map(requirement => <RequirementRow key={requirement.id} applicationId={applicationId}
            requirement={requirement} readOnly={checklist.read_only} onChange={reload} />)}
        </ul>
      </div>
      <div className="docs-sidebar">
        <div className="docs-readiness">
          <h3 className="eyebrow">Readiness</h3>
          <p className="docs-readiness-score" aria-hidden="true">{done}/{required.length}</p>
          {required.length > 0 && <progress className="question-progress" value={done} max={required.length}
            aria-label="Required documents uploaded" />}
          <p className="docs-progress" role="status">
            {checklist.complete ? 'All required documents uploaded' : `${done} of ${required.length} required uploaded`}
          </p>
          {checklist.requirements.some(requirement => requirement.documents.length > 0) &&
            <PacketButton applicationId={applicationId} complete={checklist.complete} />}
        </div>
        <CrossCheckPanel applicationId={applicationId} version={`${version ?? ''}-${attempt}`} />
      </div>
    </div>
    {checklist.other.length > 0 && <div className="docs-other">
      <h3>No longer needed</h3>
      <p className="docs-note">Your answers changed, so the embassy no longer asks for these. Delete them if they don't belong here.</p>
      <ul className="docs-files">
        {checklist.other.map(document => <FileRow key={document.id} applicationId={applicationId} document={document}
          readOnly={checklist.read_only} onChange={reload} />)}
      </ul>
    </div>}
  </section>
}

function RequirementRow({ applicationId, requirement, readOnly, onChange }:
  { applicationId: string; requirement: Requirement; readOnly: boolean; onChange: () => void }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const has = requirement.documents.length > 0

  async function add(file: File) {
    setBusy(true)
    setProblem('')
    try {
      await uploadDocument(applicationId, requirement.id, file)
      onChange()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : 'Could not upload that file.')
    } finally {
      setBusy(false)
    }
  }

  const titleId = `doc-${requirement.id}`
  return <li className={`docs-item${has ? ' is-done' : ''}`} aria-labelledby={titleId}>
    <div className="docs-body">
      <h3 id={titleId} tabIndex={-1}>
        {requirement.label}
        {!requirement.required && <span className="docs-tag">Optional</span>}
        <span className="visually-hidden">, </span>
        <span className={`docs-item-status status-dot${has ? ' status-dot--ok' : requirement.required ? ' status-dot--warn' : ''}`}>
          {has ? 'uploaded' : 'not uploaded yet'}
        </span>
      </h3>
      {requirement.help && <p className="docs-help">{requirement.help}</p>}
      {has && <ul className="docs-files">
        {requirement.documents.map(document => <FileRow key={document.id} applicationId={applicationId}
          document={document} readOnly={readOnly} onChange={onChange} />)}
      </ul>}
      {has && requirement.id === 'photo' && <Feature name="photo_check">
        {requirement.documents.map(document => <PhotoCheckPanel key={document.id} applicationId={applicationId} document={document} />)}
      </Feature>}
      {!readOnly && <FilePicker label={busy ? 'Uploading…' : has ? 'Add another file' : 'Upload'} busy={busy}
        primary={!has} onFile={add} onProblem={setProblem} activityId="document-upload" />}
      {problem && <p className="docs-error" role="alert">{problem}</p>}
    </div>
  </li>
}

function FileRow({ applicationId, document, readOnly, onChange }:
  { applicationId: string; document: UploadedDocument; readOnly: boolean; onChange: () => void }) {
  const [busy, setBusy] = useState<'replace' | 'delete' | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [problem, setProblem] = useState('')

  async function run(kind: 'replace' | 'delete', action: () => Promise<unknown>) {
    setBusy(kind)
    setProblem('')
    try {
      await action()
      onChange()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : 'Something went wrong. Please try again.')
      setBusy(null)
    }
  }

  return <li className="docs-file">
    <span className="docs-file-kind" aria-hidden="true">{document.content_type === 'application/pdf' ? 'PDF' : 'IMG'}</span>
    <button type="button" className="docs-file-name" onClick={() => {
      setProblem('')
      openDocument(applicationId, document).catch(failure => setProblem(failure.message))
    }} data-activity-id="document-open" title={`Open ${document.filename} in a new tab`}>
      {document.filename}<span className="docs-file-view" aria-hidden="true">View ↗</span>
    </button>
    <span className="docs-file-size">{formatSize(document.size_bytes)}</span>
    {!readOnly && !confirming && <span className="docs-file-actions">
      <FilePicker label={busy === 'replace' ? 'Replacing…' : 'Replace'} busy={busy !== null} small
        onFile={file => run('replace', () => replaceDocument(applicationId, document.id, file))}
        onProblem={setProblem} activityId="document-replace" />
      <button type="button" className="button button-secondary dash-small docs-delete" disabled={busy !== null}
        onClick={() => setConfirming(true)} data-activity-id="document-delete">Delete</button>
    </span>}
    {confirming && <span className="docs-confirm" role="group" aria-label={`Delete ${document.filename}?`}>
      <span>Delete this file?</span>
      <button type="button" className="button dash-small dash-danger" disabled={busy !== null}
        onClick={() => run('delete', () => deleteDocument(applicationId, document.id))} data-activity-id="document-delete-confirm">
        {busy === 'delete' ? 'Deleting…' : 'Delete'}
      </button>
      <button type="button" className="button button-secondary dash-small" disabled={busy !== null}
        onClick={() => setConfirming(false)}>Keep it</button>
    </span>}
    {problem && <p className="docs-error docs-file-error" role="alert">{problem}</p>}
  </li>
}

function PhotoCheckPanel({ applicationId, document }: { applicationId: string; document: UploadedDocument }) {
  const [report, setReport] = useState<PhotoReport | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  async function run() {
    setBusy(true)
    setProblem('')
    try {
      setReport(await checkPhoto(applicationId, document.id))
    } catch (failure) {
      setReport(null)
      setProblem(failure instanceof Error ? failure.message : 'Could not check that photo.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="docs-photo-check">
    <button type="button" className="button button-secondary dash-small" onClick={() => void run()} disabled={busy}
      aria-busy={busy || undefined} data-activity-id="photo-check">
      {busy ? 'Checking…' : report ? `Check ${document.filename} again` : `Check ${document.filename} against the photo rules`}
    </button>
    {problem && <p className="docs-error" role="alert">{problem}</p>}
    {report && <div role="status">
      <p className={`docs-photo-result status-dot ${report.passed ? 'status-dot--ok' : 'status-dot--warn'}`}>
        {report.passed ? `Meets the ${report.spec} checks.` : `May not meet the ${report.spec} rules.`}
      </p>
      <ul className="docs-photo-list">
        {report.checks.map(check => <li key={check.id} className={check.passed ? 'is-passed' : 'is-failed'}>
          <span className="visually-hidden">{check.passed ? 'Passed: ' : 'Needs attention: '}</span>
          {check.message}{check.guidance && <> <strong>{check.guidance}</strong></>}
        </li>)}
      </ul>
      <p className="docs-note">{report.notice}{' '}
        <a href={report.source.url} target="_blank" rel="noopener noreferrer">{report.source.label}</a></p>
    </div>}
  </div>
}

type PickerProps = {
  label: string
  busy: boolean
  onFile: (file: File) => void
  onProblem: (message: string) => void
  activityId: string
  primary?: boolean
  small?: boolean
}

function FilePicker({ label, busy, onFile, onProblem, activityId, primary = false, small = false }: PickerProps) {
  const input = useRef<HTMLInputElement>(null)
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = '' // choosing the same file again still triggers a change
    if (!file) return
    const problem = checkDocumentFile(file)
    onProblem(problem ?? '')
    if (!problem) onFile(file)
  }
  return <>
    <button type="button" className={`button ${primary ? 'button-primary' : 'button-secondary'} dash-small${small ? '' : ' docs-pick'}`}
      disabled={busy} aria-busy={busy || undefined} onClick={() => input.current?.click()} data-activity-id={activityId}>
      {label}
    </button>
    <input ref={input} type="file" accept={DOCUMENT_TYPES.join(',')} hidden onChange={onChange} />
  </>
}

function PacketButton({ applicationId, complete }: { applicationId: string; complete: boolean }) {
  const [busy, setBusy] = useState(false)
  async function download() {
    setBusy(true)
    try {
      await downloadPacket(applicationId)
      toast.success('Downloaded your packet. It holds your documents, so keep it somewhere private.')
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : 'Could not prepare your packet.')
    } finally {
      setBusy(false)
    }
  }
  return <div className="docs-packet">
    <button type="button" className="button button-secondary dash-small" disabled={busy} aria-busy={busy}
      onClick={() => void download()} data-activity-id="documents-packet">{busy ? 'Preparing…' : 'Download print-ready packet'}</button>
    <p className="docs-note">{complete ? 'A cover checklist, then every document in the order to hand them in.'
      : 'Missing documents are marked on the cover, so you can still print what you have.'}</p>
  </div>
}
