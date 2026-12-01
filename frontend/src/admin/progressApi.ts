import { protectedFetch } from '../auth'

export type Stage = 'answering' | 'stopped' | 'documents' | 'submitted' | 'approved' | 'refused'
export type ProgressRow = {
  application_id: string; traveler_id: number; traveler_name: string; traveler_email: string; title: string
  destination: string; status: string; stage: Stage; answered: number; total: number; uploads: number
  paid: boolean; updated_at: string; stuck: boolean
}
export type ProgressPage = { rows: ProgressRow[]; counts: Record<Stage | 'stuck', number> }
export type NudgeKind = 'finish_questions' | 'upload_documents' | 'offer_help'

export async function getProgress(show: 'active' | 'stuck' | 'all'): Promise<ProgressPage> {
  const response = await protectedFetch(`/admin-api/progress?show=${show}`, { cache: 'no-store', silent: true })
  if (!response.ok) throw new Error(response.status === 403 ? 'Admin access required.' : 'Could not load progress.')
  return await response.json() as ProgressPage
}

export async function nudge(applicationId: string, kind: NudgeKind): Promise<void> {
  const response = await protectedFetch(`/admin-api/progress/${applicationId}/nudge`, {
    method: 'POST', cache: 'no-store', silent: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind }),
  })
  if (!response.ok) throw new Error('Could not send the message.')
}
