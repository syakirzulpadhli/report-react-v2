import type { ReportType } from '../types'

const CACHE_KEY = 'sidebar_report_types_cache_v1'

export const readSidebarCache = (): ReportType[] => {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(CACHE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as { items?: ReportType[] }
    return Array.isArray(parsed?.items) ? parsed.items : []
  } catch {
    return []
  }
}

export const writeSidebarCache = (items: ReportType[]) => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify({ items }))
  } catch {
    // ignore
  }
}

export const clearSidebarCache = () => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(CACHE_KEY)
  } catch {
    // ignore
  }
}

export const filterPublished = (items: ReportType[]) =>
  items.filter((type) => type.status === 'published')
