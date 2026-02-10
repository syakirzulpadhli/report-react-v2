import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useReportMutations, useReportTypesQuery, useReportsQuery } from '../data/reportQueries'
import { ChartConfig, Report } from '../types'
import {
  createEmptyRow,
  createId,
  getFlattenedColumns,
  isPercentColumn,
  normalizeDefinition,
  nowIso,
} from '../utils'
import EmptyState from '../components/EmptyState'

export default function ReportsNew() {
  const { data: reportTypes = [], isLoading } = useReportTypesQuery()
  const { data: reports = [] } = useReportsQuery()
  const { create } = useReportMutations()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const preselected = searchParams.get('typeId') ?? ''

  const [typeId, setTypeId] = useState(preselected)
  const periodKind = 'monthly'
  const now = new Date()
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear] = useState(now.getFullYear())
  const [creating, setCreating] = useState(false)

  const selectedType = reportTypes.find((type) => type.id === typeId)
  const selectedTypeId = selectedType?.id
  const monthOptions = useMemo(() => Array.from({ length: 12 }, (_, index) => index + 1), [])
  const usedMonths = useMemo(() => {
    if (!selectedTypeId) return []
    return reports
      .filter(
        (report) =>
          report.reportTypeId === selectedTypeId &&
          report.period.kind === 'monthly' &&
          report.period.year === year,
      )
      .map((report) => report.period.month)
      .filter((value): value is number => typeof value === 'number')
  }, [reports, selectedTypeId, year])
  const usedMonthSet = useMemo(() => new Set(usedMonths), [usedMonths])
  const hasAvailableMonths = usedMonths.length < 12
  const isMonthTaken = usedMonthSet.has(month)

  useEffect(() => {
    if (!selectedType) return
    if (!hasAvailableMonths) return
    if (!isMonthTaken) return
    const next = monthOptions.find((value) => !usedMonthSet.has(value))
    if (next) setMonth(next)
  }, [selectedType, year, hasAvailableMonths, isMonthTaken, monthOptions, usedMonthSet])
  const normalizedDefinition = useMemo(
    () => (selectedType ? normalizeDefinition(selectedType.definition) : undefined),
    [selectedType],
  )
  const flattenedColumns = useMemo(
    () => (normalizedDefinition ? getFlattenedColumns(normalizedDefinition) : []),
    [normalizedDefinition],
  )
  const getDefaultSeriesType = (columnType: string, isPercent: boolean) =>
    isPercent ? 'line' : 'bar'

  const defaultChart = useMemo<ChartConfig | undefined>(() => {
    if (!selectedType) return undefined
    const xCandidates = flattenedColumns.filter((column) =>
      ['text', 'date'].includes(column.type),
    )
    const yCandidates = flattenedColumns.filter((column) => {
      if (isPercentColumn(column)) return column.chartable !== false
      return column.type === 'number' && column.chartable !== false
    })
    const fallbackYKeys = yCandidates.slice(0, 2).map((column) => column.id)
    const fallback: ChartConfig = {
      type: 'bar',
      xKey: xCandidates[0]?.id,
      yKeys: fallbackYKeys,
      seriesTypes: fallbackYKeys.reduce<Record<string, 'bar' | 'line'>>((acc, key) => {
        const column = yCandidates.find((item) => item.id === key)
        if (column) acc[key] = getDefaultSeriesType(column.type, isPercentColumn(column))
        return acc
      }, {}),
    }
    if (!selectedType.chartDefaults) return fallback

    const base = selectedType.chartDefaults
    const validX = base.xKey && xCandidates.some((column) => column.id === base.xKey)
    const validY = (base.yKeys ?? []).filter((key) =>
      yCandidates.some((column) => column.id === key),
    )
    const nextSeriesTypes = validY.reduce<Record<string, 'bar' | 'line'>>((acc, key) => {
      const column = yCandidates.find((item) => item.id === key)
      const existing = base.seriesTypes?.[key]
      if (existing === 'bar' || existing === 'line') {
        acc[key] = existing
      } else if (column) {
        acc[key] = getDefaultSeriesType(column.type, isPercentColumn(column))
      }
      return acc
    }, {})
    return {
      type: base.type ?? fallback.type,
      xKey: validX ? base.xKey : undefined,
      yKeys: validY,
      seriesTypes: Object.keys(nextSeriesTypes).length > 0 ? nextSeriesTypes : undefined,
    }
  }, [selectedType, flattenedColumns])

  const handleCreate = async () => {
    if (!selectedType || isMonthTaken || !hasAvailableMonths || creating) return
    setCreating(true)
    const timestamp = nowIso()
    const report: Report = {
      id: createId(),
      reportTypeId: selectedType.id,
      period: {
        kind: periodKind,
        month: periodKind === 'monthly' ? month : undefined,
        year,
      },
      status: 'draft',
      rows: [createEmptyRow(selectedType.definition)],
      chartConfig: defaultChart,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    try {
      const saved = await create.mutateAsync(report)
      navigate(`/reports/${saved.id}`)
    } catch {
      // ignore, surface via UI if needed
    } finally {
      setCreating(false)
    }
  }

  if (isLoading) {
    return <div className="card p-6 text-sm text-[color:var(--muted)]">Loading modules...</div>
  }

  if (reportTypes.length === 0) {
    return (
      <EmptyState
        title="You need a module first"
        description="Create a module before generating reports for a month or year."
        action={
          <Link to="/report-types/new" className="primary-button">
            Create module
          </Link>
        }
      />
    )
  }

  return (
    <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="section-title">New report</p>
            <h1 className="mt-2 text-2xl font-semibold">Choose module & period</h1>
          </div>
        <button
          onClick={handleCreate}
          className="primary-button"
          disabled={!selectedType || isMonthTaken || !hasAvailableMonths || creating}
        >
          {creating && <span className="spinner spinner-sm" aria-hidden="true" />}
          {creating ? 'Creating...' : 'Create report'}
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="card p-6 space-y-4">
          <div>
            <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
              Module
            </label>
            <select
              value={typeId}
              onChange={(event) => setTypeId(event.target.value)}
              className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
            >
              <option value="">Select a module</option>
              {reportTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name} ({type.status})
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
                Month
              </label>
              <select
                value={month}
                onChange={(event) => setMonth(Number(event.target.value))}
                className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
              >
                {monthOptions.map((value) => (
                  <option key={value} value={value} disabled={usedMonthSet.has(value)}>
                    {new Date(0, value - 1).toLocaleString('en-US', { month: 'long' })}
                    {usedMonthSet.has(value) ? ' (already created)' : ''}
                  </option>
                ))}
              </select>
              {!hasAvailableMonths ? (
                <p className="mt-2 text-xs text-[color:var(--muted)]">
                  All months already have reports for this year.
                </p>
              ) : isMonthTaken ? (
                <p className="mt-2 text-xs text-[color:var(--accent)]">
                  A report already exists for this month.
                </p>
              ) : null}
            </div>
            <div>
              <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
                Year
              </label>
              <input
                type="number"
                value={year}
                onChange={(event) => setYear(Number(event.target.value))}
                className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="card p-6">
          <p className="section-title">Preview</p>
          <h2 className="mt-3 text-lg font-semibold">{selectedType?.name ?? 'Select a module'}</h2>
          <p className="mt-2 text-sm text-[color:var(--muted)]">
            {selectedType
              ? `${normalizedDefinition?.groups.length ?? 0} header groups - ${flattenedColumns.length} columns`
              : 'Choose a module to see its structure.'}
          </p>
          {selectedType && (
            <div className="mt-4 space-y-2 text-xs text-[color:var(--muted)]">
              {flattenedColumns.map((column) => (
                <div key={column.id} className="flex items-center justify-between">
                  <span>{column.label}</span>
                  <span>{isPercentColumn(column) ? 'percent' : column.type}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

