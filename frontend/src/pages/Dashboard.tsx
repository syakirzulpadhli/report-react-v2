import { Link } from 'react-router-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Rectangle,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  LineChart,
  Line,
} from 'recharts'
import type { TooltipProps } from 'recharts'
import { useReportTypesQuery, useReportsQuery } from '../data/reportQueries'
import {
  buildColumnLabelMap,
  buildTimeSeriesData,
  downloadSvgAsPng,
  formatPeriod,
  getFlattenedColumns,
  isPercentColumn,
  normalizeDefinition,
  TIME_GRANULARITIES,
} from '../utils'
import type { YearlyChartConfig } from '../types'

const formatDate = (value?: string) => {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
}

const getNumericValue = (row: Record<string, string | number>, key: string) => {
  const raw = row[key]
  const num = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(num) ? num : 0
}

const isZeroish = (value: number) => Math.abs(value) < 1e-9

export default function Dashboard() {
  const { data: reportTypes = [] } = useReportTypesQuery()
  const { data: reports = [] } = useReportsQuery()
  const [selectedTypeId, setSelectedTypeId] = useState('')
  const [selectedYear, setSelectedYear] = useState<number | undefined>(undefined)
  const chartContainerRef = useRef<HTMLDivElement | null>(null)
  const [exportingChart, setExportingChart] = useState(false)

  const summary = useMemo(() => {
    const drafts = reports.filter((report) => report.status === 'draft').length
    const submitted = reports.filter((report) => report.status === 'submitted').length
    return { reportTypes: reportTypes.length, drafts, submitted }
  }, [reportTypes, reports])

  const reportTypeSummary = useMemo(() => {
    return reportTypes
      .map((type) => {
        const related = reports.filter((report) => report.reportTypeId === type.id)
        const drafts = related.filter((report) => report.status === 'draft').length
        const submitted = related.filter((report) => report.status === 'submitted').length
        const lastUpdated = related
          .map((report) => report.updatedAt)
          .sort((a, b) => b.localeCompare(a))[0]
        return {
          id: type.id,
          name: type.name,
          drafts,
          submitted,
          total: related.length,
          lastUpdated,
        }
      })
      .sort((a, b) => b.total - a.total)
  }, [reportTypes, reports])

  const draftQueue = useMemo(() => {
    return reports
      .filter((report) => report.status === 'draft')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 6)
  }, [reports])


  const chartTypes = useMemo(
    () =>
      reportTypes.filter((type) =>
        getFlattenedColumns(normalizeDefinition(type.definition)).some(
          (column) =>
            (isPercentColumn(column) ||
              (column.type === 'number' && !isPercentColumn(column))) &&
            column.chartable !== false,
        ),
      ),
    [reportTypes],
  )

  useEffect(() => {
    if (chartTypes.length === 0) {
      setSelectedTypeId('')
      return
    }
    setSelectedTypeId((current) =>
      chartTypes.some((type) => type.id === current) ? current : chartTypes[0].id,
    )
  }, [chartTypes])

  const selectedType =
    chartTypes.find((type) => type.id === selectedTypeId) ?? chartTypes[0]
  const selectedDefinition = useMemo(
    () => (selectedType ? normalizeDefinition(selectedType.definition) : undefined),
    [selectedType],
  )
  const selectedColumns = useMemo(
    () => (selectedDefinition ? getFlattenedColumns(selectedDefinition) : []),
    [selectedDefinition],
  )
  const yearlySeriesCandidates = useMemo(
    () =>
      selectedColumns.filter(
        (column) =>
          column.type === 'number' &&
          !isPercentColumn(column) &&
          column.chartable !== false,
      ),
    [selectedColumns],
  )

  const timeView = TIME_GRANULARITIES.monthly
  const fallbackYear = new Date().getFullYear()
  const availableYears = useMemo(() => {
    const years = timeView.getAvailableYears?.(reports) ?? []
    return years.length === 0 ? [fallbackYear] : years
  }, [reports, timeView, fallbackYear])

  useEffect(() => {
    if (!timeView.supportsYearFilter) {
      setSelectedYear(undefined)
      return
    }
    setSelectedYear((current) =>
      current && availableYears.includes(current)
        ? current
        : availableYears[availableYears.length - 1],
    )
  }, [availableYears, timeView.supportsYearFilter])

  const columnLabelById = useMemo(
    () => (selectedDefinition ? buildColumnLabelMap(selectedDefinition) : new Map()),
    [selectedDefinition],
  )

  const percentById = useMemo(
    () => new Map(selectedColumns.map((column) => [column.id, isPercentColumn(column)])),
    [selectedColumns],
  )

  const fallbackYearlyConfig = useMemo<YearlyChartConfig>(() => {
    const seriesIds = yearlySeriesCandidates.slice(0, 4).map((column) => column.id)
    return {
      type: 'stacked-bar',
      seriesIds,
      aggregations: seriesIds.reduce<Record<string, 'sum'>>((acc, id) => {
        acc[id] = 'sum'
        return acc
      }, {}),
      topN: undefined,
    }
  }, [yearlySeriesCandidates])

  const yearlyChartConfig = useMemo(() => {
    const base = selectedType?.yearlyChartDefaults ?? fallbackYearlyConfig
    const validSeries = (base.seriesIds ?? []).filter((id) =>
      yearlySeriesCandidates.some((column) => column.id === id),
    )
    const baseAgg = base.aggregations ?? {}
    const nextAgg = validSeries.reduce<Record<string, 'sum'>>((acc, id) => {
      acc[id] = baseAgg[id] ?? 'sum'
      return acc
    }, {})
    return {
      type: base.type ?? fallbackYearlyConfig.type,
      seriesIds: validSeries,
      aggregations: Object.keys(nextAgg).length > 0 ? nextAgg : undefined,
      topN: base.topN ?? undefined,
    }
  }, [selectedType, fallbackYearlyConfig, yearlySeriesCandidates])

  const submittedReports = useMemo(
    () =>
      reports.filter(
        (report) =>
          report.reportTypeId === selectedType?.id &&
          report.status === 'submitted' &&
          report.period.kind === 'monthly',
      ),
    [reports, selectedType?.id],
  )

  const chartData = useMemo(() => {
    if (!selectedDefinition || yearlyChartConfig.seriesIds.length === 0) return []
    return buildTimeSeriesData({
      reports: submittedReports,
      columns: selectedColumns,
      metricIds: yearlyChartConfig.seriesIds,
      granularity: timeView,
      options: { year: selectedYear },
    })
  }, [submittedReports, selectedColumns, yearlyChartConfig.seriesIds, timeView, selectedYear, selectedDefinition])

  const renderedSeriesIds = useMemo(() => {
    const base = yearlyChartConfig.seriesIds
    const topN = yearlyChartConfig.topN ?? undefined
    if (!topN || topN <= 0 || base.length <= topN) return base
    const totals = new Map(base.map((id) => [id, 0]))
    chartData.forEach((row) => {
      base.forEach((id) => {
        totals.set(id, (totals.get(id) ?? 0) + Number(row[id] ?? 0))
      })
    })
    return [...base]
      .sort((a, b) => {
        const diff = (totals.get(b) ?? 0) - (totals.get(a) ?? 0)
        if (diff !== 0) return diff
        return base.indexOf(a) - base.indexOf(b)
      })
      .slice(0, topN)
  }, [yearlyChartConfig.seriesIds, yearlyChartConfig.topN, chartData])

  const chartReady =
    selectedType &&
    renderedSeriesIds.length > 0 &&
    chartData.length === 12 &&
    submittedReports.length > 0
  const metricLabel = columnLabelById.get(renderedSeriesIds[0] ?? '') ?? 'Total'

  const exportChartPng = async () => {
    const svg = chartContainerRef.current?.querySelector('svg')
    if (!svg || !selectedType || exportingChart) return
    const yearLabel = selectedYear ? `_${selectedYear}` : ''
    setExportingChart(true)
    try {
      await downloadSvgAsPng(svg, `yearly_chart_${selectedType.name}${yearLabel}.png`)
    } finally {
      setExportingChart(false)
    }
  }

  const tooltipFormatter = useMemo<TooltipProps<string | number, string>['formatter']>(() => {
    return (value, name, props) => {
      const label = typeof name === 'number' ? String(name) : name
      const key =
        typeof props?.dataKey === 'number'
          ? String(props.dataKey)
          : props?.dataKey ?? label
      if (percentById.get(key)) {
        const num = Number(value)
        if (!Number.isFinite(num)) return [value, label]
        return [`${num.toFixed(2)}%`, label]
      }
      const num = Number(value)
      if (!Number.isFinite(num)) return [value, label]
      return [num.toLocaleString('en-US', { maximumFractionDigits: 2 }), label]
    }
  }, [percentById])

  const stackedBarShape = useMemo<((props: unknown) => JSX.Element) | undefined>(() => {
    if (renderedSeriesIds.length === 0) return undefined
    const Shape = (shapeProps: unknown): JSX.Element => {
      const { x, y, width, height, fill, payload, dataKey } = (shapeProps ?? {}) as {
        x?: number
        y?: number
        width?: number
        height?: number
        fill?: string
        payload?: Record<string, string | number>
        dataKey?: string | number
      }
      const hiddenBar = (
        <Rectangle x={0} y={0} width={0} height={0} fill="transparent" radius={[0, 0, 0, 0]} />
      )
      if (!payload || dataKey === undefined || dataKey === null) return hiddenBar
      const key = String(dataKey)
      const value = getNumericValue(payload, key)
      if (isZeroish(value)) return hiddenBar
      const sign = value < 0 ? -1 : 1
      const visibleSignedKeys = renderedSeriesIds.filter((seriesKey) => {
        const seriesValue = getNumericValue(payload, seriesKey)
        if (isZeroish(seriesValue)) return false
        return (seriesValue < 0 ? -1 : 1) === sign
      })
      if (visibleSignedKeys.length === 0) return hiddenBar
      const isCap = visibleSignedKeys[visibleSignedKeys.length - 1] === key
      const baseX = typeof x === 'number' ? x : 0
      const baseY = typeof y === 'number' ? y : 0
      const baseWidth = typeof width === 'number' ? width : 0
      const baseHeight = typeof height === 'number' ? height : 0
      if (baseWidth === 0 || baseHeight === 0) return hiddenBar
      const radius: [number, number, number, number] = isCap
        ? sign > 0
          ? [6, 6, 0, 0]
          : [0, 0, 6, 6]
        : [0, 0, 0, 0]
      return (
        <Rectangle
          x={baseX}
          y={baseY}
          width={baseWidth}
          height={baseHeight}
          fill={fill}
          radius={radius}
        />
      )
    }
    Shape.displayName = 'DashboardStackedBarShape'
    return Shape
  }, [renderedSeriesIds])

  return (
    <div className="space-y-6">
      <section className="card px-8 py-6">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div>
            <p className="section-title">Dashboard</p>
            <h1 className="mt-2 text-3xl font-semibold">Operational reporting overview</h1>
            <p className="mt-2 text-sm text-[color:var(--muted)]">
              Track reporting coverage, submission progress, and performance trends across all templates
              in one executive view.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/report-types/new" className="primary-button">
              New module
            </Link>
            <Link to="/reports/new" className="ghost-button">
              New report
            </Link>
          </div>
        </div>
      </section>

      <section className="card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="section-title">Yearly chart</p>
            <h2 className="mt-2 text-2xl font-semibold">Reporting trend</h2>
            <p className="mt-2 text-sm text-[color:var(--muted)]">
              Month-by-month summary using yearly chart defaults.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={selectedType?.id ?? ''}
              onChange={(event) => setSelectedTypeId(event.target.value)}
              className="rounded-full border border-[color:var(--line)] bg-white px-3 py-1.5 text-xs font-semibold"
              disabled={chartTypes.length === 0}
            >
              {chartTypes.length === 0 && <option value="">No chartable modules</option>}
              {chartTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
            {timeView.supportsYearFilter && (
              <select
                value={selectedYear ?? ''}
                onChange={(event) => setSelectedYear(Number(event.target.value))}
                className="rounded-full border border-[color:var(--line)] bg-white px-3 py-1.5 text-xs font-semibold"
              >
                {availableYears.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={exportChartPng}
              disabled={!chartReady || exportingChart}
              className="rounded-full border border-[color:var(--line)] px-3 py-1.5 text-xs font-semibold text-[color:var(--ink)] hover:bg-[color:var(--paper)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {exportingChart && <span className="spinner spinner-sm" aria-hidden="true" />}
              {exportingChart ? 'Exporting...' : 'Export PNG'}
            </button>
          </div>
        </div>

        {selectedType && (
          <div className="mt-4 flex items-center justify-between gap-4 text-sm text-[color:var(--muted)]">
            <div>
              <span className="section-title">Now showing</span>
              <div className="mt-1 text-base font-semibold text-[color:var(--ink)]">
                {selectedType.name}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs uppercase tracking-[0.2em] text-[color:var(--muted)]">
                Metric
              </div>
              <div className="mt-1 text-sm font-semibold text-[color:var(--ink)]">{metricLabel}</div>
            </div>
          </div>
        )}

        <div className="mt-6">
          {!chartReady ? (
            <div className="rounded-2xl border border-dashed border-[color:var(--line)] px-6 py-10 text-sm text-[color:var(--muted)]">
              {reportTypes.length === 0
                ? 'Create a module with numeric columns to see yearly totals.'
                : 'Submit at least one report to generate a chart.'}
            </div>
          ) : (
            <div className="h-[420px] pt-4" ref={chartContainerRef}>
              <ResponsiveContainer width="100%" height="100%">
                {yearlyChartConfig.type === 'multi-line' ? (
                  <LineChart data={chartData} margin={{ top: 24, right: 20, bottom: 24, left: 12 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="label" tick={{ fontSize: 12 }} padding={{ left: 16, right: 16 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip formatter={tooltipFormatter} />
                    <Legend />
                    {renderedSeriesIds.map((key, index) => (
                      <Line
                        key={key}
                        type="monotone"
                        dataKey={key}
                        name={columnLabelById.get(key) ?? key}
                        stroke={index % 2 === 0 ? '#d26b2b' : '#1f6f61'}
                        strokeWidth={3}
                        dot={{ r: 4 }}
                      />
                    ))}
                  </LineChart>
                ) : (
                  <BarChart
                    data={chartData}
                    margin={{ top: 24, right: 20, bottom: 24, left: 12 }}
                    barCategoryGap="28%"
                    barGap={6}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="label" tick={{ fontSize: 12 }} padding={{ left: 16, right: 16 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip formatter={tooltipFormatter} />
                    <Legend />
                    {renderedSeriesIds.map((key, index) => (
                      <Bar
                        key={key}
                        dataKey={key}
                        name={columnLabelById.get(key) ?? key}
                        stackId="yearly"
                        fill={index % 2 === 0 ? '#d26b2b' : '#1f6f61'}
                        shape={stackedBarShape}
                      />
                    ))}
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card p-5">
          <div className="text-sm text-[color:var(--muted)]">Modules</div>
          <div className="mt-2 text-3xl font-semibold">{summary.reportTypes}</div>
          <div className="mt-1 text-xs text-[color:var(--muted)]">Active templates</div>
        </div>
        <div className="card p-5">
          <div className="text-sm text-[color:var(--muted)]">Draft reports</div>
          <div className="mt-2 text-3xl font-semibold">{summary.drafts}</div>
          <div className="mt-1 text-xs text-[color:var(--muted)]">In progress</div>
        </div>
        <div className="card p-5">
          <div className="text-sm text-[color:var(--muted)]">Submitted</div>
          <div className="mt-2 text-3xl font-semibold">{summary.submitted}</div>
          <div className="mt-1 text-xs text-[color:var(--muted)]">Approved totals</div>
        </div>
        <div className="card p-5">
          <div className="text-sm text-[color:var(--muted)]">Chartable templates</div>
          <div className="mt-2 text-3xl font-semibold">{chartTypes.length}</div>
          <div className="mt-1 text-xs text-[color:var(--muted)]">Metrics ready</div>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="card p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="section-title">Coverage</p>
                <h2 className="mt-2 text-xl font-semibold">Module coverage</h2>
                <p className="mt-2 text-sm text-[color:var(--muted)]">
                  Monitor activity and submission status across all templates.
                </p>
              </div>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-[0.2em] text-[color:var(--muted)]">
                    <th className="pb-2">Module</th>
                    <th className="pb-2">Drafts</th>
                    <th className="pb-2">Submitted</th>
                    <th className="pb-2">Total</th>
                    <th className="pb-2">Last update</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[color:var(--line)]">
                  {reportTypeSummary.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-sm text-[color:var(--muted)]">
                        No modules created yet.
                      </td>
                    </tr>
                  ) : (
                    reportTypeSummary.map((item) => (
                      <tr key={item.id}>
                        <td className="py-3 font-semibold">{item.name}</td>
                        <td className="py-3">{item.drafts}</td>
                        <td className="py-3">{item.submitted}</td>
                        <td className="py-3">{item.total}</td>
                        <td className="py-3">{formatDate(item.lastUpdated)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="section-title">Draft queue</p>
                <h2 className="mt-2 text-xl font-semibold">Reports in progress</h2>
              </div>
              <Link to="/reports" className="ghost-button">
                View all
              </Link>
            </div>
            <div className="mt-4">
              {draftQueue.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[color:var(--line)] px-6 py-6 text-sm text-[color:var(--muted)]">
                  No drafts pending submission.
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {draftQueue.map((report) => {
                    const reportType = reportTypes.find((type) => type.id === report.reportTypeId)
                    return (
                      <Link
                        key={report.id}
                        to={`/reports/${report.id}`}
                        className="card-dark flex items-center justify-between px-5 py-4 transition hover:-translate-y-0.5"
                      >
                        <div>
                          <div className="text-xs uppercase tracking-[0.2em] text-[color:var(--muted)]">
                            {formatPeriod(report.period)}
                          </div>
                          <div className="mt-2 text-lg font-semibold">
                            {reportType?.name ?? 'Unnamed type'}
                          </div>
                        </div>
                        <span className="accent-chip">Draft</span>
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="card p-6">
            <p className="section-title">Insights</p>
            <h2 className="mt-2 text-xl font-semibold">Readiness snapshot</h2>
            <div className="mt-4 space-y-3 text-sm text-[color:var(--muted)]">
              <div className="flex items-center justify-between">
                <span>Total reports</span>
                <span className="font-semibold text-[color:var(--ink)]">{reports.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Years with data</span>
                <span className="font-semibold text-[color:var(--ink)]">{availableYears.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Chartable metrics</span>
                <span className="font-semibold text-[color:var(--ink)]">{yearlySeriesCandidates.length}</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
