import type { Session } from '@supabase/supabase-js'
import {
  adminRequest,
  apiFetch,
  backendUrl,
  authenticatedHeaders,
  ApiError,
  readJson,
} from '@/shared/api/http'

export interface ResumeDocument {
  id: string
  title: string
  sizeBytes: number
  updatedAt: string
}
export interface ResumeLibrary {
  activeId: string
  documents: ResumeDocument[]
}
export const resumeDownloadUrl = `${backendUrl}/api/v1/resume.pdf`

export async function fetchResume(signal?: AbortSignal) {
  return readJson<ResumeDocument>(
    await apiFetch(`${backendUrl}/api/v1/resume`, {
      signal,
      cache: 'no-store',
    }),
    'Unable to load resume.',
  )
}
export async function fetchResumePdf(signal?: AbortSignal, session?: Session, id?: string) {
  const path = id
    ? `/api/v1/admin/resumes/${encodeURIComponent(id)}/preview.pdf`
    : '/api/v1/resume/preview.pdf'
  const response = await apiFetch(`${backendUrl}${path}`, {
    signal,
    cache: 'no-store',
    headers: session ? authenticatedHeaders(session) : undefined,
  })
  if (!response.ok || !response.headers.get('content-type')?.includes('application/pdf'))
    throw new ApiError('Unable to load PDF.', response.status)
  return response.blob()
}
export function fetchResumeLibrary(session: Session, signal?: AbortSignal) {
  return adminRequest<ResumeLibrary>('/api/v1/admin/resumes', session, {
    signal,
    cache: 'no-store',
  })
}
export function uploadResume(title: string, file: File, session: Session, signal?: AbortSignal) {
  const body = new FormData()
  body.set('title', title)
  body.set('file', file)
  return adminRequest<ResumeDocument>('/api/v1/admin/resumes', session, {
    method: 'POST',
    body,
    signal,
  })
}
export function publishResume(id: string, session: Session, signal?: AbortSignal) {
  return adminRequest<ResumeDocument>('/api/v1/admin/resumes/active', session, {
    method: 'PUT',
    body: JSON.stringify({ id }),
    signal,
  })
}
