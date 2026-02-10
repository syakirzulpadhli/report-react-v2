import { Link } from 'react-router-dom'
import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { getFlattenedColumns, normalizeDefinition } from '../utils'
import Badge from '../components/Badge'
import EmptyState from '../components/EmptyState'
import { useReportTypeMutations, useReportTypesQuery } from '../data/reportQueries'

export default function ReportTypesList() {
  const { data: reportTypes = [], isLoading } = useReportTypesQuery()
  const { remove } = useReportTypeMutations()
  const [page, setPage] = useState(1)
  const pageSize = 10
  const [sortKey, setSortKey] = useState<'name' | 'groups' | 'columns' | 'status'>('name')
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(reportTypes.length / pageSize)),
    [reportTypes.length],
  )

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages)
    }
  }, [page, totalPages])

  const pageStart = (page - 1) * pageSize
  const pageEnd = pageStart + pageSize
  const sortedReportTypes = useMemo(() => {
    const sorted = [...reportTypes]
    const direction = sortDirection === 'asc' ? 1 : -1
    const tieBreak = (a: (typeof reportTypes)[number], b: (typeof reportTypes)[number]) => {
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
      const aDef = normalizeDefinition(a.definition)
      const bDef = normalizeDefinition(b.definition)
      switch (sortKey) {
        case 'name':
          aValue = a.name
          bValue = b.name
          break
        case 'groups':
          aValue = aDef.groups.length
          bValue = bDef.groups.length
          break
        case 'columns':
          aValue = getFlattenedColumns(aDef).length
          bValue = getFlattenedColumns(bDef).length
          break
        case 'status':
          aValue = a.status
          bValue = b.status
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
  }, [reportTypes, sortDirection, sortKey])

  const pagedReportTypes = sortedReportTypes.slice(pageStart, pageEnd)

  const sortIndicator = (key: typeof sortKey) => {
    if (sortKey !== key) return <ArrowUpDown size={12} className="inline-block" />
    return sortDirection === 'asc' ? (
      <ArrowUp size={12} className="inline-block" />
    ) : (
      <ArrowDown size={12} className="inline-block" />
    )
  }

  const handleDelete = (id: string, name: string) => {
    if (remove.isPending) return
    const ok = window.confirm(`Delete "${name}" and all reports created from this module?`)
    if (!ok) return
    setPendingDeleteId(id)
    remove.mutate(id, {
      onSettled: () => setPendingDeleteId(null),
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="section-title">Modules</p>
          <h1 className="mt-2 text-2xl font-semibold">Modules</h1>
        </div>
        <Link to="/report-types/new" className="primary-button">
          Create module
        </Link>
      </div>
      {remove.isPending && (
        <div className="flex items-center gap-2 text-xs text-[color:var(--muted)]">
          <span className="spinner spinner-sm" aria-hidden="true" />
          Syncing module changes...
        </div>
      )}

      {isLoading ? (
        <div className="card p-6 text-sm text-[color:var(--muted)]">Loading modules...</div>
      ) : reportTypes.length === 0 ? (
        <EmptyState
          title="No modules yet"
          description="Define the structure of your module first: headers, columns, and computed totals."
          action={
            <Link to="/report-types/new" className="primary-button">
              Start a module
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
                        setSortKey('name')
                        setSortDirection((prev) =>
                          sortKey === 'name' && prev === 'asc' ? 'desc' : 'asc',
                        )
                      }}
                      className="hover:text-[color:var(--ink)]"
                    >
                      Module <span className="ml-1 text-[color:var(--muted)]">{sortIndicator('name')}</span>
                    </button>
                  </th>
                  <th className="px-6 py-4">
                    <button
                      type="button"
                      onClick={() => {
                        setSortKey('groups')
                        setSortDirection((prev) =>
                          sortKey === 'groups' && prev === 'asc' ? 'desc' : 'asc',
                        )
                      }}
                      className="hover:text-[color:var(--ink)]"
                    >
                      Groups <span className="ml-1 text-[color:var(--muted)]">{sortIndicator('groups')}</span>
                    </button>
                  </th>
                  <th className="px-6 py-4">
                    <button
                      type="button"
                      onClick={() => {
                        setSortKey('columns')
                        setSortDirection((prev) =>
                          sortKey === 'columns' && prev === 'asc' ? 'desc' : 'asc',
                        )
                      }}
                      className="hover:text-[color:var(--ink)]"
                    >
                      Columns <span className="ml-1 text-[color:var(--muted)]">{sortIndicator('columns')}</span>
                    </button>
                  </th>
                  <th className="px-6 py-4">
                    <button
                      type="button"
                      onClick={() => {
                        setSortKey('status')
                        setSortDirection((prev) =>
                          sortKey === 'status' && prev === 'asc' ? 'desc' : 'asc',
                        )
                      }}
                      className="hover:text-[color:var(--ink)]"
                    >
                      Status <span className="ml-1 text-[color:var(--muted)]">{sortIndicator('status')}</span>
                    </button>
                  </th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[color:var(--line)]">
                {pagedReportTypes.map((type) => {
                  const normalized = normalizeDefinition(type.definition)
                  const columnCount = getFlattenedColumns(normalized).length
                  const isRowDeleting = pendingDeleteId === type.id
                  return (
                    <tr key={type.id} className="align-middle">
                      <td className="px-6 py-4 font-semibold">{type.name}</td>
                      <td className="px-6 py-4">{normalized.groups.length}</td>
                      <td className="px-6 py-4">{columnCount}</td>
                      <td className="px-6 py-4">
                        <Badge
                          label={type.status === 'published' ? 'Published' : 'Draft'}
                          tone={type.status === 'published' ? 'success' : 'warning'}
                        />
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Link
                            to={`/report-types/${type.id}/edit`}
                            className="rounded-full border border-[color:var(--line)] px-3 py-1 text-xs font-semibold text-[color:var(--ink)] hover:bg-[color:var(--paper)]"
                          >
                            Edit
                          </Link>
                          <Link
                            to={`/reports/new?typeId=${type.id}`}
                            className="rounded-full bg-[color:var(--ink)] px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
                          >
                            New report
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleDelete(type.id, type.name)}
                            disabled={remove.isPending}
                            className="inline-flex items-center gap-2 rounded-full border border-red-200 px-3 py-1 text-xs font-semibold text-red-600 transition hover:border-red-300 hover:bg-red-50"
                          >
                            {isRowDeleting && <span className="spinner spinner-sm" aria-hidden="true" />}
                            {isRowDeleting ? 'Deleting...' : 'Delete'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {reportTypes.length > pageSize && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--line)] px-6 py-4 text-sm">
              <div className="text-[color:var(--muted)]">
                Showing {pageStart + 1}-{Math.min(pageEnd, reportTypes.length)} of {reportTypes.length}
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
