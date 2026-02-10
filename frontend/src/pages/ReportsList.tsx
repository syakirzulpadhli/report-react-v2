import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { reportsKey, useReportMutations, useReportTypesQuery, useReportsQuery } from '../data/reportQueries'
import Badge from '../components/Badge'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import EmptyState from '../components/EmptyState'
import { useAuthStore } from '../authStore'
import { nowIso } from '../utils'
import type { Report } from '../types'

export default function ReportsList() {
  const { data: reportTypes = [], isLoading: reportTypesLoading } = useReportTypesQuery()
  const { data: reports = [], isLoading: reportsLoading } = useReportsQuery()
  const { update } = useReportMutations()
  const queryClient = useQueryClient()
  const [statusFilter, setStatusFilter] = useState('all')
  const [yearFilter, setYearFilter] = useState('all')
  const [sortKey, setSortKey] = useState<
    'no' | 'module' | 'month' | 'year' | 'status' | 'preparedBy' | 'submittedAt'
  >('submittedAt')
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc')
  const [page, setPage] = useState(1)
  const pageSize = 10
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const currentUser = useAuthStore((state) => state.currentUser)
  const [pendingRevertId, setPendingRevertId] = useState<string | null>(null)

  const publishedModules = useMemo(
    () => reportTypes.filter((type) => type.status === 'published'),
    [reportTypes],
  )

  const moduleId = searchParams.get('moduleId') ?? ''
  const selectedModule = publishedModules.find((type) => type.id === moduleId)

  useEffect(() => {
    if (!moduleId && publishedModules.length > 0) {
      setSearchParams({ moduleId: publishedModules[0].id })
    }
  }, [moduleId, publishedModules, setSearchParams])

  const filteredReports = useMemo(() => {
    return reports.filter((report) => {
      if (selectedModule && report.reportTypeId !== selectedModule.id) return false
      if (statusFilter !== 'all' && report.status !== statusFilter) return false
      if (yearFilter !== 'all' && String(report.period.year) !== yearFilter) return false
      return true
    })
  }, [reports, selectedModule, statusFilter, yearFilter])

  const availableYears = useMemo(() => {
    const years = Array.from(new Set(reports.map((report) => report.period.year)))
    return years.sort((a, b) => b - a)
  }, [reports])

  useEffect(() => {
    setPage(1)
  }, [statusFilter, yearFilter, selectedModule?.id])

  const buildCurrentUserLabel = useCallback(() => {
    if (!currentUser) return ''
    const salutationLabel = currentUser.salutations
      ? currentUser.salutations.map((item) => item.shortLabel).filter(Boolean).join(' ')
      : ''
    return [currentUser.rank, salutationLabel, currentUser.name]
      .map((value) => (value ?? '').trim())
      .filter(Boolean)
      .join(' ')
  }, [currentUser])

  const getPreparedBy = useCallback(
    (report: typeof filteredReports[number]) => {
    if (currentUser && report.createdBy && report.createdBy === currentUser.id) {
      return buildCurrentUserLabel() || '-'
    }
    return report.preparedBy ?? '-'
    },
    [buildCurrentUserLabel, currentUser],
  )

  const getModuleName = useCallback(
    (report: typeof filteredReports[number]) =>
      reportTypes.find((type) => type.id === report.reportTypeId)?.name ?? 'Untitled',
    [reportTypes],
  )

  const getSubmittedAt = useCallback(
    (report: typeof filteredReports[number]) =>
      report.status === 'submitted' ? report.updatedAt : '',
    [],
  )

  const formatSubmittedAt = (value?: string) => {
    if (!value) return '-'
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return '-'
    const dd = String(date.getDate()).padStart(2, '0')
    const mm = String(date.getMonth() + 1).padStart(2, '0')
    const yyyy = date.getFullYear()
    const hh = String(date.getHours()).padStart(2, '0')
    const min = String(date.getMinutes()).padStart(2, '0')
    return `${dd}-${mm}-${yyyy} ${hh}:${min}`
  }

  const handleRevert = (report: (typeof reports)[number]) => {
    if (report.status !== 'submitted' || pendingRevertId) return
    const previous = queryClient.getQueryData<Report[]>(reportsKey) ?? reports
    const optimistic = { ...report, status: 'draft', updatedAt: nowIso() }
    setPendingRevertId(report.id)
    queryClient.setQueryData<Report[]>(reportsKey, (current = []) =>
      (current ?? []).map((item) => (item.id === report.id ? optimistic : item)),
    )
    update.mutate(optimistic, {
      onError: () => {
        queryClient.setQueryData(reportsKey, previous)
      },
      onSettled: () => {
        setPendingRevertId(null)
      },
    })
  }

  const sortedReports = useMemo(() => {
    const sorted = [...filteredReports]
    const direction = sortDirection === 'asc' ? 1 : -1
    const tieBreak = (a: (typeof filteredReports)[number], b: (typeof filteredReports)[number]) => {
      const aStamp = Date.parse(a.createdAt ?? '') || 0
      const bStamp = Date.parse(b.createdAt ?? '') || 0
      if (aStamp === bStamp) {
        return a.id.localeCompare(b.id) * direction
      }
      return aStamp > bStamp ? direction : -direction
    }
    sorted.sort((a, b) => {
      let aValue: string | number = ''
      let bValue: string | number = ''
      switch (sortKey) {
        case 'no':
          aValue = a.createdAt
          bValue = b.createdAt
          break
        case 'module':
          aValue = getModuleName(a)
          bValue = getModuleName(b)
          break
        case 'month':
          aValue = a.period.month ?? 0
          bValue = b.period.month ?? 0
          break
        case 'year':
          aValue = a.period.year
          bValue = b.period.year
          break
        case 'status':
          aValue = a.status
          bValue = b.status
          break
        case 'preparedBy':
          aValue = getPreparedBy(a)
          bValue = getPreparedBy(b)
          break
        case 'submittedAt':
          aValue = getSubmittedAt(a)
          bValue = getSubmittedAt(b)
          break
      }
      if (aValue === bValue) return tieBreak(a, b)
      if (typeof aValue === 'number' && typeof bValue === 'number') {
        return aValue > bValue ? direction : -direction
      }
      const compared = String(aValue).localeCompare(String(bValue)) * direction
      if (compared === 0) return tieBreak(a, b)
      return compared
    })
    return sorted
  }, [filteredReports, sortDirection, sortKey, getModuleName, getPreparedBy, getSubmittedAt])

  const sortIndicator = (key: typeof sortKey) => {
    if (sortKey !== key) return <ArrowUpDown size={12} className="inline-block" />
    return sortDirection === 'asc' ? (
      <ArrowUp size={12} className="inline-block" />
    ) : (
      <ArrowDown size={12} className="inline-block" />
    )
  }

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(sortedReports.length / pageSize)),
    [sortedReports.length],
  )

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages)
    }
  }, [page, totalPages])

  const pageStart = (page - 1) * pageSize
  const pageEnd = pageStart + pageSize
  const pagedReports = sortedReports.slice(pageStart, pageEnd)

  useEffect(() => {
    if (moduleId && !selectedModule && publishedModules.length > 0) {
      navigate('/reports')
    }
  }, [moduleId, selectedModule, publishedModules, navigate])

  if (reportTypesLoading || reportsLoading) {
    return <div className="card p-6 text-sm text-[color:var(--muted)]">Loading reports...</div>
  }

  if (publishedModules.length === 0) {
    return (
      <EmptyState
        title="No published modules yet"
        description="Publish a module to start generating reports."
        action={
          <Link to="/report-types" className="primary-button">
            Go to modules
          </Link>
        }
      />
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="section-title">Reports</p>
          <h1 className="mt-2 text-2xl font-semibold">
            Reports - {selectedModule?.name ?? 'Select a module'}
          </h1>
        </div>
        <Link
          to={selectedModule ? `/reports/new?typeId=${selectedModule.id}` : '/reports/new'}
          className="primary-button"
        >
          Create report
        </Link>
      </div>
      {(pendingRevertId || update.isPending) && (
        <div className="flex items-center gap-2 text-xs text-[color:var(--muted)]">
          <span className="spinner spinner-sm" aria-hidden="true" />
          Syncing report changes...
        </div>
      )}

      <div className="card p-5">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
              Status
            </label>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
            >
              <option value="all">All</option>
              <option value="draft">Draft</option>
              <option value="submitted">Submitted</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
              Year
            </label>
            <select
              value={yearFilter}
              onChange={(event) => setYearFilter(event.target.value)}
              className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
            >
              <option value="all">All years</option>
              {availableYears.map((year) => (
                <option key={year} value={String(year)}>
                  {year}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {filteredReports.length === 0 ? (
        <EmptyState
          title={
            selectedModule ? 'No reports for this module yet' : 'Select a module to view reports'
          }
          description={
            selectedModule
              ? 'Create a report to start tracking this module.'
              : 'Choose a module from the sidebar to view its reports.'
          }
          action={
            <Link
              to={selectedModule ? `/reports/new?typeId=${selectedModule.id}` : '/reports/new'}
              className="primary-button"
            >
              Create report
            </Link>
          }
        />
      ) : (
        <div className="card p-0">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-[0.2em] text-[color:var(--muted)]">
                  <th className="px-6 py-4">
                    <button
                      type="button"
                      onClick={() => {
                        setSortKey('no')
                        setSortDirection((prev) => (sortKey === 'no' && prev === 'asc' ? 'desc' : 'asc'))
                      }}
                      className="hover:text-[color:var(--ink)]"
                    >
                      No <span className="ml-1 text-[color:var(--muted)]">{sortIndicator('no')}</span>
                    </button>
                  </th>
                  <th className="px-6 py-4">
                    <button
                      type="button"
                      onClick={() => {
                        setSortKey('module')
                        setSortDirection((prev) => (sortKey === 'module' && prev === 'asc' ? 'desc' : 'asc'))
                      }}
                      className="hover:text-[color:var(--ink)]"
                    >
                      Module <span className="ml-1 text-[color:var(--muted)]">{sortIndicator('module')}</span>
                    </button>
                  </th>
                  <th className="px-6 py-4">
                    <button
                      type="button"
                      onClick={() => {
                        setSortKey('month')
                        setSortDirection((prev) => (sortKey === 'month' && prev === 'asc' ? 'desc' : 'asc'))
                      }}
                      className="hover:text-[color:var(--ink)]"
                    >
                      Month <span className="ml-1 text-[color:var(--muted)]">{sortIndicator('month')}</span>
                    </button>
                  </th>
                  <th className="px-6 py-4">
                    <button
                      type="button"
                      onClick={() => {
                        setSortKey('year')
                        setSortDirection((prev) => (sortKey === 'year' && prev === 'asc' ? 'desc' : 'asc'))
                      }}
                      className="hover:text-[color:var(--ink)]"
                    >
                      Year <span className="ml-1 text-[color:var(--muted)]">{sortIndicator('year')}</span>
                    </button>
                  </th>
                  <th className="px-6 py-4">
                    <button
                      type="button"
                      onClick={() => {
                        setSortKey('status')
                        setSortDirection((prev) => (sortKey === 'status' && prev === 'asc' ? 'desc' : 'asc'))
                      }}
                      className="hover:text-[color:var(--ink)]"
                    >
                      Status <span className="ml-1 text-[color:var(--muted)]">{sortIndicator('status')}</span>
                    </button>
                  </th>
                  <th className="px-6 py-4">
                    <button
                      type="button"
                      onClick={() => {
                        setSortKey('preparedBy')
                        setSortDirection((prev) => (sortKey === 'preparedBy' && prev === 'asc' ? 'desc' : 'asc'))
                      }}
                      className="hover:text-[color:var(--ink)]"
                    >
                      Prepared by <span className="ml-1 text-[color:var(--muted)]">{sortIndicator('preparedBy')}</span>
                    </button>
                  </th>
                  <th className="px-6 py-4">
                    <button
                      type="button"
                      onClick={() => {
                        setSortKey('submittedAt')
                        setSortDirection((prev) =>
                          sortKey === 'submittedAt' && prev === 'asc' ? 'desc' : 'asc',
                        )
                      }}
                      className="hover:text-[color:var(--ink)]"
                    >
                      Date submitted <span className="ml-1 text-[color:var(--muted)]">{sortIndicator('submittedAt')}</span>
                    </button>
                  </th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[color:var(--line)]">
                {pagedReports.map((report, index) => {
                  const reportType = reportTypes.find((type) => type.id === report.reportTypeId)
                  const preparedBy = getPreparedBy(report)
                  const submittedAt = getSubmittedAt(report)
                  return (
                    <tr key={report.id} className="align-middle">
                      <td className="px-6 py-4 font-semibold">{pageStart + index + 1}</td>
                      <td className="px-6 py-4">{reportType?.name ?? 'Untitled'}</td>
                      <td className="px-6 py-4">
                        {report.period.month
                          ? new Date(0, report.period.month - 1).toLocaleString('en-US', { month: 'long' })
                          : '-'}
                      </td>
                      <td className="px-6 py-4">{report.period.year}</td>
                      <td className="px-6 py-4">
                        <Badge
                          label={report.status === 'submitted' ? 'Submitted' : 'Draft'}
                          tone={report.status === 'submitted' ? 'success' : 'warning'}
                        />
                      </td>
                      <td className="px-6 py-4">{preparedBy}</td>
                      <td className="px-6 py-4">{formatSubmittedAt(submittedAt)}</td>
                      <td className="px-6 py-4">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Link
                            to={`/reports/${report.id}`}
                            className="rounded-full border border-[color:var(--line)] px-3 py-1 text-xs font-semibold text-[color:var(--ink)] hover:bg-[color:var(--paper)]"
                          >
                            Open
                          </Link>
                          {report.status === 'submitted' ? (
                            <button
                              type="button"
                              onClick={() => handleRevert(report)}
                              className="rounded-full bg-[color:var(--ink)] px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
                            >
                              Revert to draft
                            </button>
                          ) : (
                            <span className="rounded-full border border-[color:var(--line)] px-3 py-1 text-xs font-semibold text-[color:var(--muted)]">
                              Draft
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {filteredReports.length > pageSize && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--line)] px-6 py-4 text-sm">
              <div className="text-[color:var(--muted)]">
                Showing {pageStart + 1}-{Math.min(pageEnd, sortedReports.length)} of {sortedReports.length}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  disabled={page === 1}
                  className="rounded-full border border-[color:var(--line)] px-3 py-1 text-xs font-semibold text-[color:var(--ink)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Prev
                </button>
                <span className="text-xs text-[color:var(--muted)]">
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                  disabled={page === totalPages}
                  className="rounded-full border border-[color:var(--line)] px-3 py-1 text-xs font-semibold text-[color:var(--ink)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
