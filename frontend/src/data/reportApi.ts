import { apiFetch } from '../api'
import type { Report, ReportType } from '../types'

type ApiList<T> = { ok: boolean; items: T[] }
type ApiItem<T> = { ok: boolean; item: T | null }

const parseError = async (response: Response) => {
  try {
    const data = await response.json()
    if (data && typeof data.error === 'string') {
      return data.error
    }
  } catch {
    // ignore
  }
  return 'Request failed.'
}

const requireOk = async <T>(response: Response): Promise<T> => {
  if (!response.ok) {
    throw new Error(await parseError(response))
  }
  return (await response.json()) as T
}

export const fetchReportTypes = async () => {
  const response = await apiFetch('/report-types')
  const data = await requireOk<ApiList<ReportType>>(response)
  return data.items
}

export const createReportType = async (payload: ReportType) => {
  const response = await apiFetch('/report-types', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  const data = await requireOk<ApiItem<ReportType>>(response)
  if (!data.item) throw new Error('Failed to create report type.')
  return data.item
}

export const updateReportType = async (payload: ReportType) => {
  const response = await apiFetch(`/report-types/${payload.id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  const data = await requireOk<ApiItem<ReportType>>(response)
  if (!data.item) throw new Error('Failed to update report type.')
  return data.item
}

export const deleteReportType = async (id: string) => {
  const response = await apiFetch(`/report-types/${id}`, { method: 'DELETE' })
  await requireOk<{ ok: boolean }>(response)
  return id
}

export const fetchReports = async (params?: { reportTypeId?: string; status?: string }) => {
  const search = new URLSearchParams()
  if (params?.reportTypeId) search.set('reportTypeId', params.reportTypeId)
  if (params?.status) search.set('status', params.status)
  const response = await apiFetch(`/reports${search.toString() ? `?${search}` : ''}`)
  const data = await requireOk<ApiList<Report>>(response)
  return data.items
}

export const createReport = async (payload: Report) => {
  const response = await apiFetch('/reports', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  const data = await requireOk<ApiItem<Report>>(response)
  if (!data.item) throw new Error('Failed to create report.')
  return data.item
}

export const updateReport = async (payload: Report) => {
  const response = await apiFetch(`/reports/${payload.id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  const data = await requireOk<ApiItem<Report>>(response)
  if (!data.item) throw new Error('Failed to update report.')
  return data.item
}

export const deleteReport = async (id: string) => {
  const response = await apiFetch(`/reports/${id}`, { method: 'DELETE' })
  await requireOk<{ ok: boolean }>(response)
  return id
}
