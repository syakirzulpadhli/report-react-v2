import { Link, useParams } from 'react-router-dom'
import { useMemo, useRef, useState, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  ComposedChart,
  Rectangle,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts'
import type { TooltipProps } from 'recharts'
import { reportsKey, useReportMutations, useReportTypesQuery, useReportsQuery } from '../data/reportQueries'
import {
  computePercentValue,
  computeRowSum,
  createEmptyRow,
  formatPeriod,
  buildColumnLabelMap,
  getFlattenedColumns,
  isPercentColumn,
  normalizeDefinition,
  sumColumn,
  downloadSvgAsPng,
  nowIso,
} from '../utils'
import Badge from '../components/Badge'
import EmptyState from '../components/EmptyState'
import type { ColumnDef, Report, ReportRow } from '../types'
import TableHeader from '../components/TableHeader'
import * as XLSX from 'xlsx'

const normalizeHeader = (value: string) =>
  value
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[_-]/g, '')
    .replace(/[^a-z0-9]/g, '')

const excelMonthMap: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
}

const pad2 = (value: number) => String(value).padStart(2, '0')

const parseDateValue = (value: unknown) => {
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'number') {
    const parsed = XLSX.SSF.parse_date_code(value)
    if (!parsed) return ''
    return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`
  }
  const text = String(value).trim()
  if (!text) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
  const alphaMatch = text.match(/^(\d{1,2})-([A-Za-z]{3,})-(\d{4})$/)
  if (alphaMatch) {
    const day = Number(alphaMatch[1])
    const monthKey = alphaMatch[2].slice(0, 3).toLowerCase()
    const month = excelMonthMap[monthKey]
    const year = Number(alphaMatch[3])
    if (month && year) {
      return `${year}-${pad2(month)}-${pad2(day)}`
    }
  }
  const numericMatch = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (numericMatch) {
    const day = Number(numericMatch[1])
    const month = Number(numericMatch[2])
    const year = Number(numericMatch[3])
    if (month >= 1 && month <= 12) {
      return `${year}-${pad2(month)}-${pad2(day)}`
    }
  }
  const parsed = Date.parse(text)
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10)
  }
  return ''
}

const parseNumberValue = (value: unknown) => {
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'number') return String(value)
  const cleaned = String(value).replace(/,/g, '').trim()
  if (!cleaned) return ''
  const num = Number(cleaned)
  if (!Number.isFinite(num)) return null
  return String(num)
}

const EMPTY_DEFINITION = { groups: [], standaloneColumns: [] }
const EMPTY_ROWS: ReportRow[] = []

const isMappingEqual = (
  a: Record<string, number | null>,
  b: Record<string, number | null>,
) => {
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  for (const key of aKeys) {
    if (a[key] !== b[key]) return false
  }
  return true
}

export default function ReportEditor() {
  const { id } = useParams()
  const queryClient = useQueryClient()
  const { data: reports = [], isLoading: reportsLoading } = useReportsQuery()
  const { data: reportTypes = [], isLoading: reportTypesLoading } = useReportTypesQuery()
  const { update } = useReportMutations()
  const report = reports.find((item) => item.id === id)

  const reportType = reportTypes.find((type) => type.id === report?.reportTypeId)
  const reportTypeDefinition = reportType?.definition
  const definition = useMemo(
    () => (reportTypeDefinition ? normalizeDefinition(reportTypeDefinition) : undefined),
    [reportTypeDefinition],
  )
  const safeDefinition = definition ?? EMPTY_DEFINITION
  const columns = useMemo(() => getFlattenedColumns(safeDefinition), [safeDefinition])
  const reportRows = report?.rows ?? EMPTY_ROWS
  const chartContainerRef = useRef<HTMLDivElement | null>(null)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const saveStateTimeout = useRef<number | null>(null)
  const [submitPending, setSubmitPending] = useState(false)
  const [exportingType, setExportingType] = useState<'template' | 'csv' | 'pdf' | 'chart' | null>(null)
  const exportTimeout = useRef<number | null>(null)
  const [importingFile, setImportingFile] = useState(false)
  const [importApplying, setImportApplying] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [importStep, setImportStep] = useState(1)
  const [importFile, setImportFile] = useState<File | null>(null)
  const [importWorkbook, setImportWorkbook] = useState<XLSX.WorkBook | null>(null)
  const [sheetNames, setSheetNames] = useState<string[]>([])
  const [selectedSheet, setSelectedSheet] = useState('')
  const [sheetRows, setSheetRows] = useState<unknown[][]>([])
  const [headerRow, setHeaderRow] = useState<string[]>([])
  const [columnMapping, setColumnMapping] = useState<Record<string, number | null>>({})
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace')
  const [allowSkipRequired, setAllowSkipRequired] = useState(false)
  const [showExportMenu, setShowExportMenu] = useState(false)
  const xCandidates = useMemo(
    () => columns.filter((column) => ['text', 'date'].includes(column.type)),
    [columns],
  )
  const yCandidates = useMemo(
    () =>
      columns.filter((column) => {
        if (isPercentColumn(column)) return column.chartable !== false
        return column.type === 'number' && column.chartable !== false
      }),
    [columns],
  )
  const columnLabelById = useMemo(
    () => (definition ? buildColumnLabelMap(definition) : new Map()),
    [definition],
  )
  const columnTypeById = useMemo(
    () => new Map(columns.map((column) => [column.id, column.type])),
    [columns],
  )
  const percentById = useMemo(
    () => new Map(columns.map((column) => [column.id, isPercentColumn(column)])),
    [columns],
  )

  const importableColumns = useMemo(
    () =>
      columns.filter(
        (column) =>
          !isPercentColumn(column) &&
          column.calculation?.kind !== 'sum',
      ),
    [columns],
  )

  useEffect(() => {
    if (!importWorkbook || !selectedSheet) return
    const sheet = importWorkbook.Sheets[selectedSheet]
    if (!sheet) return
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true }) as unknown[][]
    const header = (rows[0] ?? []).map((cell) => String(cell ?? '').trim())
    setSheetRows(rows.slice(1))
    setHeaderRow(header)
  }, [importWorkbook, selectedSheet])

  useEffect(() => {
    if (headerRow.length === 0) {
      setColumnMapping((current) => (Object.keys(current).length === 0 ? current : {}))
      return
    }
    const headerIndex = new Map<string, number>()
    headerRow.forEach((label, index) => {
      if (!label) return
      headerIndex.set(normalizeHeader(label), index)
    })
    const nextMapping: Record<string, number | null> = {}
    importableColumns.forEach((column) => {
      const label = columnLabelById.get(column.id) ?? column.label
      const candidates = [
        label,
        column.label,
        column.id,
      ].map((value) => normalizeHeader(value))
      const match = candidates
        .map((candidate) => headerIndex.get(candidate))
        .find((index) => index !== undefined)
      nextMapping[column.id] = match ?? null
    })
    setColumnMapping((current) => (isMappingEqual(current, nextMapping) ? current : nextMapping))
  }, [headerRow, importableColumns, columnLabelById])

  useEffect(() => {
    return () => {
      if (saveStateTimeout.current) window.clearTimeout(saveStateTimeout.current)
      if (exportTimeout.current) window.clearTimeout(exportTimeout.current)
    }
  }, [])

  const isLoading = reportsLoading || reportTypesLoading

  const readOnly = report?.status === 'submitted'

  const commitReport = (nextReport: Report, intent: 'autosave' | 'submit' | 'import' = 'autosave') => {
    const stamped = { ...nextReport, updatedAt: nowIso() }
    queryClient.setQueryData<Report[]>(reportsKey, (current = []) => {
      const list = current ?? []
      return list.map((item) => (item.id === stamped.id ? stamped : item))
    })
    if (saveStateTimeout.current) window.clearTimeout(saveStateTimeout.current)
    setSaveState('saving')
    if (intent === 'submit') setSubmitPending(true)
    if (intent === 'import') setImportApplying(true)
    update.mutate(stamped, {
      onSuccess: () => {
        setSaveState('saved')
        if (saveStateTimeout.current) window.clearTimeout(saveStateTimeout.current)
        saveStateTimeout.current = window.setTimeout(() => {
          setSaveState('idle')
        }, 1500)
      },
      onError: () => {
        setSaveState('error')
        if (saveStateTimeout.current) window.clearTimeout(saveStateTimeout.current)
        saveStateTimeout.current = window.setTimeout(() => {
          setSaveState('idle')
        }, 2000)
      },
      onSettled: () => {
        if (intent === 'submit') setSubmitPending(false)
        if (intent === 'import') setImportApplying(false)
      },
    })
  }

  const updateCell = (rowIndex: number, column: ColumnDef, value: string) => {
    if (readOnly || !report) return
    const rows = [...report.rows]
    const row = { ...rows[rowIndex], [column.id]: value }
    rows[rowIndex] = row
    commitReport({ ...report, rows })
  }

  const addRow = () => {
    if (readOnly || !report) return
    commitReport({
      ...report,
      rows: [...report.rows, createEmptyRow(safeDefinition)],
    })
  }

  const removeRow = (rowIndex: number) => {
    if (readOnly || !report) return
    commitReport({
      ...report,
      rows: report.rows.filter((_, index) => index !== rowIndex),
    })
  }

  const submitReport = () => {
    if (!report) return
    if (submitPending) return
    commitReport({ ...report, status: 'submitted' }, 'submit')
  }

  const buildFilenameBase = () => {
    const name = reportType?.name ?? 'report'
    const periodLabel = report ? formatPeriod(report.period) : 'period'
    return `${name}-${periodLabel}`.replace(/\s+/g, '_')
  }

  const startExportIndicator = (type: 'template' | 'csv' | 'pdf') => {
    if (exportTimeout.current) window.clearTimeout(exportTimeout.current)
    setExportingType(type)
    exportTimeout.current = window.setTimeout(() => {
      setExportingType(null)
    }, 900)
  }

  const exportCsv = () => {
    if (!report || columns.length === 0 || exportingType) return
    startExportIndicator('csv')
    const header = columns.map((column) => columnLabelById.get(column.id) ?? column.label)
    const rows = report.rows.map((row) =>
      columns.map((column) => {
        if (isPercentColumn(column)) {
          return `${computePercentValue(report.rows, row, column).toFixed(2)}%`
        }
        if (column.type === 'number' && column.calculation?.kind === 'sum') {
          return String(computeRowSum(row, column.calculation.sourceColumnIds))
        }
        return row[column.id] ?? ''
      }),
    )
    const totalRow = columns.map((column, index) => {
      if (index === 0) return 'TOTAL'
      if (isPercentColumn(column)) return '100%'
      if (column.type === 'number' && column.aggregatable) return totals[column.id] ?? ''
      return ''
    })
    const escapeCell = (value: string) => {
      const safe = String(value ?? '')
      if (/[",\n]/.test(safe)) {
        return `"${safe.replace(/"/g, '""')}"`
      }
      return safe
    }
    const csv = [header, ...rows, totalRow].map((line) => line.map(escapeCell).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `${buildFilenameBase()}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(link.href)
  }

  const exportPdf = () => {
    if (!report || columns.length === 0 || exportingType) return
    startExportIndicator('pdf')
    const header = columns.map((column) => columnLabelById.get(column.id) ?? column.label)
    const rows = report.rows.map((row) =>
      columns.map((column) => {
        if (isPercentColumn(column)) {
          return `${computePercentValue(report.rows, row, column).toFixed(2)}%`
        }
        if (column.type === 'number' && column.calculation?.kind === 'sum') {
          return String(computeRowSum(row, column.calculation.sourceColumnIds))
        }
        return row[column.id] ?? ''
      }),
    )
    const totalRow = columns.map((column, index) => {
      if (index === 0) return 'TOTAL'
      if (isPercentColumn(column)) return '100%'
      if (column.type === 'number' && column.aggregatable) return totals[column.id] ?? ''
      return ''
    })
    const tableRows = [...rows, totalRow]
      .map(
        (line) =>
          `<tr>${line.map((cell) => `<td>${String(cell ?? '')}</td>`).join('')}</tr>`,
      )
      .join('')

    const html = `
      <html>
        <head>
          <title>${buildFilenameBase()}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 24px; }
            h1 { font-size: 18px; margin-bottom: 8px; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; }
            th, td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; }
            th { background: #f5f5f5; text-transform: uppercase; letter-spacing: .1em; font-size: 10px; }
          </style>
        </head>
        <body>
          <h1>${reportType?.name ?? 'Report'} - ${formatPeriod(report.period)}</h1>
          <table>
            <thead><tr>${header.map((label) => `<th>${label}</th>`).join('')}</tr></thead>
            <tbody>${tableRows}</tbody>
          </table>
        </body>
      </html>
    `
    const win = window.open('', '_blank')
    if (!win) return
    win.document.open()
    win.document.write(html)
    win.document.close()
    win.focus()
    win.print()
  }

  const exportChartPng = async () => {
    const svg = chartContainerRef.current?.querySelector('svg')
    if (!svg || exportingType) return
    if (exportTimeout.current) window.clearTimeout(exportTimeout.current)
    setExportingType('chart')
    try {
      await downloadSvgAsPng(svg, `${buildFilenameBase()}_chart.png`)
    } finally {
      setExportingType(null)
    }
  }

  const handleImportFile = async (file: File) => {
    setImportingFile(true)
    try {
      const data = await file.arrayBuffer()
      const workbook = XLSX.read(data, { type: 'array' })
      setImportFile(file)
      setImportWorkbook(workbook)
      setSheetNames(workbook.SheetNames)
      setSelectedSheet(workbook.SheetNames[0] ?? '')
      setImportStep(1)
    } finally {
      setImportingFile(false)
    }
  }

  const resetImport = () => {
    setImportFile(null)
    setImportWorkbook(null)
    setSheetNames([])
    setSelectedSheet('')
    setSheetRows([])
    setHeaderRow([])
    setColumnMapping({})
    setImportMode('replace')
    setAllowSkipRequired(false)
    setImportStep(1)
    setImportingFile(false)
    setImportApplying(false)
  }

  const requiredUnmapped = useMemo(
    () =>
      importableColumns.filter(
        (column) => column.required && (columnMapping[column.id] === null || columnMapping[column.id] === undefined),
      ),
    [importableColumns, columnMapping],
  )

  const importPreview = useMemo(() => {
    const errors: { row: number; reason: string }[] = []
    const importedRows: ReportRow[] = []
    let detected = 0
    sheetRows.forEach((row, rowIndex) => {
      const mappedValues = importableColumns.map((column) => {
        const index = columnMapping[column.id]
        if (index === null || index === undefined) return ''
        return row[index]
      })
      const hasValues = mappedValues.some((value) => value !== null && value !== undefined && String(value).trim() !== '')
      if (!hasValues) return
      detected += 1
      const nextRow: ReportRow = {}
      let rowHasError = false
      importableColumns.forEach((column) => {
        const index = columnMapping[column.id]
        if (index === null || index === undefined) {
          nextRow[column.id] = ''
          return
        }
        const raw = row[index]
        if (column.type === 'number') {
          const parsed = parseNumberValue(raw)
          if (parsed === null) {
            rowHasError = true
            errors.push({ row: rowIndex + 2, reason: `Invalid number in ${column.label}` })
            return
          }
          nextRow[column.id] = parsed === '' ? '' : String(parsed)
        } else if (column.type === 'date') {
          const parsed = parseDateValue(raw)
          if (!parsed && raw !== null && raw !== undefined && String(raw).trim() !== '') {
            rowHasError = true
            errors.push({ row: rowIndex + 2, reason: `Invalid date in ${column.label}` })
            return
          }
          nextRow[column.id] = parsed
        } else {
          nextRow[column.id] = raw === null || raw === undefined ? '' : String(raw).trim()
        }
        if (column.required && !nextRow[column.id]) {
          rowHasError = true
          errors.push({ row: rowIndex + 2, reason: `Missing required ${column.label}` })
        }
      })
      if (rowHasError) return
      importedRows.push(nextRow)
    })
    return {
      detected,
      imported: importedRows.length,
      skipped: detected - importedRows.length,
      errors,
      rows: importedRows,
    }
  }, [sheetRows, importableColumns, columnMapping])

  const handleImportConfirm = () => {
    if (!report) return
    if (importApplying) return
    if (requiredUnmapped.length > 0 && !allowSkipRequired) return
    setImportApplying(true)
    const nextRows =
      importMode === 'replace'
        ? importPreview.rows
        : [...report.rows, ...importPreview.rows]
    commitReport({ ...report, rows: nextRows }, 'import')
    setShowImport(false)
    resetImport()
  }

  const downloadTemplate = () => {
    if (!reportType || exportingType) return
    startExportIndicator('template')
    const headers = importableColumns.map((column) => columnLabelById.get(column.id) ?? column.label)
    const worksheet = XLSX.utils.aoa_to_sheet([headers])
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Template')
    XLSX.writeFile(workbook, `${reportType.name.replace(/\s+/g, '_')}_template.xlsx`)
  }

  const totals = columns.reduce<Record<string, string>>((acc, column) => {
    if (column.type !== 'number' || !column.aggregatable || isPercentColumn(column)) return acc
    const total =
      column.calculation?.kind === 'sum'
        ? reportRows.reduce(
            (sum, row) => sum + computeRowSum(row, column.calculation?.sourceColumnIds ?? []),
            0,
          )
        : sumColumn(reportRows, column)
    acc[column.id] = total.toLocaleString('en-US', { maximumFractionDigits: 2 })
    return acc
  }, {})

  const chartConfig = useMemo(() => {
    const fallbackYKeys = yCandidates.slice(0, 2).map((column) => column.id)
    const fallback = {
      type: 'bar' as const,
      xKey: xCandidates[0]?.id,
      yKeys: fallbackYKeys,
      seriesTypes: fallbackYKeys.reduce<Record<string, 'bar' | 'line'>>((acc, key) => {
        const column = yCandidates.find((item) => item.id === key)
        if (column) acc[key] = isPercentColumn(column) ? 'line' : 'bar'
        return acc
      }, {}),
    }
    const base = report?.chartConfig ?? reportType?.chartDefaults ?? fallback
    const validX = base.xKey && xCandidates.some((column) => column.id === base.xKey)
    const validY = (base.yKeys ?? []).filter((key) =>
      yCandidates.some((column) => column.id === key),
    )
    const seriesTypes = base.seriesTypes ?? {}
    return {
      type: base.type ?? fallback.type,
      xKey: validX ? base.xKey : fallback.xKey,
      yKeys: validY,
      seriesTypes,
    }
  }, [report?.chartConfig, reportType?.chartDefaults, xCandidates, yCandidates])

  const chartData = useMemo(() => {
    if (reportRows.length === 0) return []
    return reportRows.map((row, index) => {
      const entry: Record<string, string | number> = { index: index + 1 }
      columns.forEach((column) => {
        if (isPercentColumn(column)) {
          entry[column.id] = computePercentValue(reportRows, row, column)
          return
        }
        if (column.type === 'number') {
          if (column.calculation?.kind === 'sum') {
            entry[column.id] = computeRowSum(row, column.calculation.sourceColumnIds)
          } else {
            entry[column.id] = Number(row[column.id] ?? 0)
          }
        } else {
          entry[column.id] = row[column.id] ?? ''
        }
      })
      return entry
    })
  }, [reportRows, columns])

  const barLayoutRef = useRef(
    new Map<
      number,
      {
        positions: Map<string, number>
        step?: number
      }
    >(),
  )

  const getNumericValue = (row: Record<string, string | number>, key: string) => {
    const raw = row[key]
    const num = typeof raw === 'number' ? raw : Number(raw)
    return Number.isFinite(num) ? num : 0
  }

  const isZeroish = (value: number) => Math.abs(value) < 1e-9

  const makeCompactBarShape = (seriesOrder: string[]) => {
    if (seriesOrder.length === 0) {
      return undefined
    }
    return (props: {
      x?: number
      y?: number
      width?: number
      height?: number
      fill?: string
      payload?: Record<string, string | number>
      dataKey?: string | number
      index?: number
      radius?: number | [number, number, number, number]
    }) => {
      const { x, y, width, height, fill, payload, dataKey, radius, index } = props
      if (!payload || dataKey === undefined || dataKey === null) return null
      const key = String(dataKey)
      const value = getNumericValue(payload, key)
      if (isZeroish(value)) return null
      const seriesIndex = seriesOrder.indexOf(key)
      if (seriesIndex < 0) return null
      const rowVisible = seriesOrder.filter(
        (seriesKey) => !isZeroish(getNumericValue(payload, seriesKey)),
      )
      if (rowVisible.length === 0) return null
      const visibleIndex = rowVisible.indexOf(key)
      if (visibleIndex < 0) return null
      const baseWidth = typeof width === 'number' ? width : 0
      const baseX = typeof x === 'number' ? x : 0
      const baseY = typeof y === 'number' ? y : 0
      const baseHeight = typeof height === 'number' ? height : 0
      if (baseWidth === 0 || baseHeight === 0) return null
      if (typeof index === 'number') {
        const rowLayout =
          barLayoutRef.current.get(index) ?? { positions: new Map<string, number>() }
        rowLayout.positions.set(key, baseX)
        if (!rowLayout.step && rowLayout.positions.size >= 2) {
          const entries = Array.from(rowLayout.positions.entries())
          for (let i = 0; i < entries.length; i += 1) {
            for (let j = i + 1; j < entries.length; j += 1) {
              const [keyA, xA] = entries[i]
              const [keyB, xB] = entries[j]
              const idxA = seriesOrder.indexOf(keyA)
              const idxB = seriesOrder.indexOf(keyB)
              if (idxA >= 0 && idxB >= 0 && idxA !== idxB) {
                rowLayout.step = Math.abs(xA - xB) / Math.abs(idxA - idxB)
                break
              }
            }
            if (rowLayout.step) break
          }
        }
        barLayoutRef.current.set(index, rowLayout)
      }
      const rowLayout = typeof index === 'number' ? barLayoutRef.current.get(index) : undefined
      const step = rowLayout?.step ?? baseWidth
      const seriesCount = seriesOrder.length
      const groupStart = baseX - seriesIndex * step
      const groupWidth = step * (seriesCount - 1) + baseWidth
      const compactWidth = groupWidth / rowVisible.length
      const compactX = groupStart + visibleIndex * compactWidth
      return (
        <Rectangle
          x={compactX}
          y={baseY}
          width={compactWidth}
          height={baseHeight}
          fill={fill}
          radius={radius}
        />
      )
    }
  }

  const visibleYKeys = useMemo(() => {
    if (chartData.length === 0) return []
    return chartConfig.yKeys.filter((key) =>
      chartData.some((row) => {
        const num = getNumericValue(row, key)
        return !isZeroish(num)
      }),
    )
  }, [chartConfig.yKeys, chartData])

  const displayedChartData = useMemo(() => {
    if (chartData.length === 0 || visibleYKeys.length === 0) return []
    return chartData.filter((row) =>
      visibleYKeys.some((key) => !isZeroish(getNumericValue(row, key))),
    )
  }, [chartData, visibleYKeys])

  useEffect(() => {
    barLayoutRef.current.clear()
  }, [displayedChartData.length, visibleYKeys, chartConfig.type])

  const compactBarShape = useMemo(() => makeCompactBarShape(visibleYKeys), [visibleYKeys])

  const mixedKeys = useMemo(() => {
    const resolveSeries = (key: string) =>
      chartConfig.seriesTypes?.[key] ??
      (percentById.get(key) ? 'line' : 'bar')
    const barKeys = visibleYKeys.filter((key) => resolveSeries(key) === 'bar')
    const lineKeys = visibleYKeys.filter((key) => resolveSeries(key) === 'line')
    return { barKeys, lineKeys }
  }, [chartConfig.seriesTypes, percentById, visibleYKeys])

  const compactMixedBarShape = useMemo(
    () => makeCompactBarShape(mixedKeys.barKeys),
    [mixedKeys.barKeys],
  )

  const canRender =
    chartConfig.xKey && visibleYKeys.length > 0 && displayedChartData.length > 0

  const tooltipFormatter = useMemo<TooltipProps<string | number, string>['formatter']>(() => {
    return (value, name, props) => {
      const label = typeof name === 'number' ? String(name) : name
      const key =
        typeof props?.dataKey === 'number'
          ? String(props.dataKey)
          : props?.dataKey ?? label
      const isPercent = percentById.get(key)
      const type = columnTypeById.get(key)
      if (isPercent) {
        const num = Number(value)
        if (!Number.isFinite(num)) return [value, label]
        return [`${num.toFixed(2)}%`, label]
      }
      if (type === 'number') {
        const num = Number(value)
        if (!Number.isFinite(num)) return [value, label]
        return [num.toLocaleString('en-US', { maximumFractionDigits: 2 }), label]
      }
      return [value, label]
    }
  }, [columnTypeById, percentById])

  if (isLoading) {
    return <div className="card p-6 text-sm text-[color:var(--muted)]">Loading report...</div>
  }

  if (!report || !reportType || !definition) {
    return (
      <EmptyState
        title="Report not found"
        description="Pick a report from the reports list or create a new one."
        action={
          <Link to="/reports" className="primary-button">
            Go to reports
          </Link>
        }
      />
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="section-title">Report entry</p>
          <h1 className="mt-2 text-2xl font-semibold">{reportType.name}</h1>
          <div className="mt-2 text-sm text-[color:var(--muted)]">
            {formatPeriod(report.period)} - {report.period.kind}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Badge
            label={report.status === 'submitted' ? 'Submitted' : 'Draft'}
            tone={report.status === 'submitted' ? 'success' : 'warning'}
          />
          {saveState !== 'idle' && (
            <div
              className={`flex items-center gap-2 text-xs ${
                saveState === 'error' ? 'text-[color:var(--accent)]' : 'text-[color:var(--muted)]'
              }`}
            >
              {saveState === 'saving' && <span className="spinner spinner-sm" aria-hidden="true" />}
              {saveState === 'saving'
                ? 'Saving...'
                : saveState === 'saved'
                  ? 'All changes saved'
                  : 'Save failed'}
            </div>
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="ghost-button"
              disabled={submitPending}
            >
              Import Excel
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowExportMenu((prev) => !prev)}
              className="ghost-button"
              disabled={Boolean(exportingType)}
            >
              {exportingType && <span className="spinner spinner-sm" aria-hidden="true" />}
              {exportingType ? 'Exporting...' : 'Export'}
            </button>
            {showExportMenu && (
              <>
                <button
                  type="button"
                  aria-label="Close export menu"
                  className="fixed inset-0 z-10"
                  onClick={() => setShowExportMenu(false)}
                />
                <div className="absolute right-0 z-20 mt-2 w-48 rounded-2xl border border-[color:var(--line)] bg-white p-2 shadow-soft">
                  <button
                    type="button"
                    onClick={() => {
                      downloadTemplate()
                      setShowExportMenu(false)
                    }}
                    disabled={Boolean(exportingType)}
                    className="block w-full rounded-xl px-3 py-2 text-left text-sm text-[color:var(--ink)] hover:bg-[color:var(--paper)]"
                  >
                    Download template
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportCsv()
                      setShowExportMenu(false)
                    }}
                    disabled={Boolean(exportingType)}
                    className="block w-full rounded-xl px-3 py-2 text-left text-sm text-[color:var(--ink)] hover:bg-[color:var(--paper)]"
                  >
                    Export CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportPdf()
                      setShowExportMenu(false)
                    }}
                    disabled={Boolean(exportingType)}
                    className="block w-full rounded-xl px-3 py-2 text-left text-sm text-[color:var(--ink)] hover:bg-[color:var(--paper)]"
                  >
                    Export PDF
                  </button>
                  {readOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        exportChartPng()
                        setShowExportMenu(false)
                      }}
                      disabled={!canRender || Boolean(exportingType)}
                      className="block w-full rounded-xl px-3 py-2 text-left text-sm text-[color:var(--ink)] hover:bg-[color:var(--paper)] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Export chart PNG
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          {!readOnly && (
            <button onClick={submitReport} className="primary-button" disabled={submitPending}>
              {submitPending && <span className="spinner spinner-sm" aria-hidden="true" />}
              {submitPending ? 'Submitting...' : 'Submit report'}
            </button>
          )}
        </div>
      </div>

      {readOnly && (
        <div className="card px-5 py-4 text-sm text-[color:var(--muted)]">
          This report has been submitted and is locked. Create a new report to continue editing.
        </div>
      )}

      <div className="card p-4 overflow-auto">
        <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
          <TableHeader
            definition={definition}
            extraHeaders={
              !readOnly
                ? [
                    {
                      id: 'row-actions',
                      label: 'Row',
                      align: 'center',
                    },
                  ]
                : undefined
            }
          />
          <tbody>
            {report.rows.map((row, rowIndex) => (
              <tr key={`row-${rowIndex}`}>
                {columns.map((column) => {
                  const value = row[column.id] ?? ''
                  const isPercent = isPercentColumn(column)
                  const computedPercent = isPercent
                    ? computePercentValue(report.rows, row, column).toFixed(1)
                    : ''
                  const computedValue =
                    column.type === 'number' &&
                    !isPercent &&
                    column.calculation?.kind === 'sum'
                      ? computeRowSum(row, column.calculation.sourceColumnIds)
                      : null
                  return (
                    <td key={column.id} className="border border-[color:var(--line)] px-3 py-2 align-top">
                      {isPercent ? (
                        <div className="text-sm font-semibold text-[color:var(--accent-2)]">
                          {computedPercent}%
                        </div>
                      ) : computedValue !== null ? (
                        <div className="text-sm font-semibold text-[color:var(--ink)]">
                          {computedValue.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                        </div>
                      ) : readOnly ? (
                        <div
                          className={`text-sm ${column.type === 'notes' ? 'whitespace-pre-wrap text-[color:var(--muted)]' : 'text-[color:var(--ink)]'}`}
                        >
                          {value ? value : '*'}
                        </div>
                      ) : column.type === 'notes' ? (
                        <textarea
                          value={value}
                          onChange={(event) => updateCell(rowIndex, column, event.target.value)}
                          className="min-h-[56px] w-full rounded-lg border border-[color:var(--line)] px-2 py-1 text-xs"
                        />
                      ) : (
                        <input
                          type={column.type === 'number' ? 'number' : column.type === 'date' ? 'date' : 'text'}
                          value={value}
                          onChange={(event) => updateCell(rowIndex, column, event.target.value)}
                          className="w-full rounded-lg border border-[color:var(--line)] px-2 py-1 text-xs"
                        />
                      )}
                    </td>
                  )
                })}
                {!readOnly && (
                  <td className="border border-[color:var(--line)] px-3 py-2 text-center">
                    <button
                      onClick={() => removeRow(rowIndex)}
                      className="rounded-full border border-[color:var(--line)] px-3 py-1 text-xs font-semibold"
                    >
                      Remove
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              {columns.map((column, index) => (
                <td
                  key={column.id}
                  className="border border-[color:var(--line)] bg-[color:var(--paper-strong)] px-3 py-2 text-xs font-semibold"
                >
                  {index === 0 ? 'TOTAL' : isPercentColumn(column) ? '100%' : totals[column.id] ?? ''}
                </td>
              ))}
              {!readOnly && (
                <td className="border border-[color:var(--line)] bg-[color:var(--paper-strong)] px-3 py-2 text-xs">
                  &nbsp;
                </td>
              )}
            </tr>
          </tfoot>
        </table>
      </div>

      {!readOnly && (
        <div className="flex items-center justify-between">
          <button onClick={addRow} className="ghost-button">
            Add row
          </button>
          <div className="text-xs text-[color:var(--muted)]">
            Drafts save automatically in your browser.
          </div>
        </div>
      )}

      {readOnly && (
        <section className="card p-6">
          <div>
            <p className="section-title">Charts</p>
            <h2 className="mt-2 text-lg font-semibold">Submitted report chart</h2>
          </div>
          {!canRender ? (
            <div className="mt-5 text-sm text-[color:var(--muted)]">
              Add chart defaults and data rows to see the visualization here.
            </div>
          ) : (
            <div className="mt-5 h-[360px]" ref={chartContainerRef}>
              <ResponsiveContainer width="100%" height="100%">
                {chartConfig.type === 'bar' ? (
                  <BarChart
                    data={displayedChartData}
                    margin={{ top: 24, right: 20, bottom: 24, left: 12 }}
                    barCategoryGap="28%"
                    barGap={0}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis
                      dataKey={chartConfig.xKey}
                      tick={{ fontSize: 12 }}
                      padding={{ left: 16, right: 16 }}
                    />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip formatter={tooltipFormatter} />
                    <Legend />
                    {visibleYKeys.map((key, index) => (
                      <Bar
                        key={key}
                        dataKey={key}
                        name={columnLabelById.get(key) ?? key}
                        fill={index % 2 === 0 ? '#d26b2b' : '#1f6f61'}
                        radius={[6, 6, 0, 0]}
                        shape={compactBarShape}
                      />
                    ))}
                  </BarChart>
                ) : chartConfig.type === 'line' ? (
                  <LineChart
                    data={displayedChartData}
                    margin={{ top: 24, right: 20, bottom: 24, left: 12 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis
                      dataKey={chartConfig.xKey}
                      tick={{ fontSize: 12 }}
                      padding={{ left: 16, right: 16 }}
                    />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip formatter={tooltipFormatter} />
                    <Legend />
                    {visibleYKeys.map((key, index) => (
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
                  <ComposedChart
                    data={displayedChartData}
                    margin={{ top: 24, right: 20, bottom: 24, left: 12 }}
                    barCategoryGap="28%"
                    barGap={0}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis
                      dataKey={chartConfig.xKey}
                      tick={{ fontSize: 12 }}
                      padding={{ left: 16, right: 16 }}
                    />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip formatter={tooltipFormatter} />
                    <Legend />
                    {mixedKeys.barKeys.map((key, index) => (
                      <Bar
                        key={key}
                        dataKey={key}
                        name={columnLabelById.get(key) ?? key}
                        fill={index % 2 === 0 ? '#d26b2b' : '#1f6f61'}
                        radius={[6, 6, 0, 0]}
                        shape={compactMixedBarShape}
                      />
                    ))}
                    {mixedKeys.lineKeys.map((key, index) => (
                      <Line
                        key={key}
                        type="monotone"
                        dataKey={key}
                        name={columnLabelById.get(key) ?? key}
                        stroke={index % 2 === 0 ? '#1f6f61' : '#d26b2b'}
                        strokeWidth={3}
                        dot={{ r: 4 }}
                      />
                    ))}
                  </ComposedChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
        </section>
      )}

      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 relative">
          <button
            type="button"
            aria-label="Close import"
            className="absolute inset-0 bg-black/40"
            onClick={() => {
              setShowImport(false)
              resetImport()
            }}
          />
          <div
            className="card w-full max-w-4xl overflow-hidden bg-white relative z-10"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[color:var(--line)] px-6 py-4">
              <div>
                <div className="text-xs uppercase tracking-[0.2em] text-[color:var(--muted)]">
                  Import Excel
                </div>
                <div className="mt-1 text-lg font-semibold">Step {importStep} of 3</div>
              </div>
              <button
                type="button"
                className="ghost-button"
                onClick={() => {
                  setShowImport(false)
                  resetImport()
                }}
              >
                Close
              </button>
            </div>

            <div className="max-h-[70vh] overflow-auto px-6 py-5">
              {importStep === 1 && (
                <div className="space-y-4">
                  <div>
                    <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
                      Excel file
                    </label>
                    <input
                      type="file"
                      accept=".xlsx"
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        if (file) {
                          void handleImportFile(file)
                        }
                      }}
                      disabled={importingFile || importApplying}
                      className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
                    />
                    {importFile && (
                      <p className="mt-2 text-xs text-[color:var(--muted)]">
                        {importFile.name}
                      </p>
                    )}
                    {importingFile && (
                      <div className="mt-2 flex items-center gap-2 text-xs text-[color:var(--muted)]">
                        <span className="spinner spinner-sm" aria-hidden="true" />
                        Reading workbook...
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
                      Sheet
                    </label>
                    <select
                      value={selectedSheet}
                      onChange={(event) => setSelectedSheet(event.target.value)}
                      className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
                      disabled={sheetNames.length === 0 || importingFile || importApplying}
                    >
                      <option value="">Select sheet</option>
                      {sheetNames.map((sheet) => (
                        <option key={sheet} value={sheet}>
                          {sheet}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
                      Target table
                    </label>
                    <select
                      className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
                      disabled
                    >
                      <option>Main table</option>
                    </select>
                  </div>
                </div>
              )}

              {importStep === 2 && (
                <div className="space-y-4">
                  <div>
                    <p className="section-title">Map columns</p>
                    <p className="mt-2 text-sm text-[color:var(--muted)]">
                      Match Excel headers to module fields. Unmapped columns will be ignored.
                    </p>
                  </div>
                  {importableColumns.length === 0 ? (
                    <p className="text-sm text-[color:var(--muted)]">
                      No importable columns found for this module.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {importableColumns.map((column) => (
                        <div key={column.id} className="grid gap-3 md:grid-cols-[1fr_1fr]">
                          <div className="text-sm font-semibold">
                            {columnLabelById.get(column.id) ?? column.label}
                            {column.required && (
                              <span className="ml-2 text-xs text-[color:var(--accent)]">
                                Required
                              </span>
                            )}
                          </div>
                          <select
                            value={columnMapping[column.id] ?? ''}
                            onChange={(event) =>
                              setColumnMapping((current) => ({
                                ...current,
                                [column.id]: event.target.value === '' ? null : Number(event.target.value),
                              }))
                            }
                            disabled={importApplying}
                            className="rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
                          >
                            <option value="">Ignore</option>
                            {headerRow.map((header, index) => (
                              <option key={`${header}-${index}`} value={index}>
                                {header || `Column ${index + 1}`}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {importStep === 3 && (
                <div className="space-y-4">
                  <div>
                    <p className="section-title">Preview & confirm</p>
                    <p className="mt-2 text-sm text-[color:var(--muted)]">
                      Review detected rows and confirm how to apply the import.
                    </p>
                  </div>

                  <div className="grid gap-3 md:grid-cols-3">
                    <div className="rounded-2xl border border-[color:var(--line)] px-4 py-3 text-sm">
                      <div className="text-xs text-[color:var(--muted)]">Rows detected</div>
                      <div className="mt-1 text-lg font-semibold">{importPreview.detected}</div>
                    </div>
                    <div className="rounded-2xl border border-[color:var(--line)] px-4 py-3 text-sm">
                      <div className="text-xs text-[color:var(--muted)]">Rows imported</div>
                      <div className="mt-1 text-lg font-semibold">{importPreview.imported}</div>
                    </div>
                    <div className="rounded-2xl border border-[color:var(--line)] px-4 py-3 text-sm">
                      <div className="text-xs text-[color:var(--muted)]">Rows skipped</div>
                      <div className="mt-1 text-lg font-semibold">{importPreview.skipped}</div>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
                      Import mode
                    </label>
                    <div className="mt-2 flex gap-2">
                      {(['replace', 'append'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setImportMode(mode)}
                          disabled={importApplying}
                          className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                            importMode === mode
                              ? 'bg-[color:var(--ink)] text-white'
                              : 'border border-[color:var(--line)] text-[color:var(--ink)] hover:bg-[color:var(--paper)]'
                          }`}
                        >
                          {mode === 'replace' ? 'Replace' : 'Append'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {requiredUnmapped.length > 0 && (
                    <div className="rounded-2xl border border-[color:var(--line)] bg-[color:var(--paper)] px-4 py-3 text-sm text-[color:var(--muted)]">
                      Required fields not mapped: {requiredUnmapped.map((column) => column.label).join(', ')}
                      <label className="mt-2 flex items-center gap-2 text-sm text-[color:var(--ink)]">
                        <input
                          type="checkbox"
                          checked={allowSkipRequired}
                          onChange={(event) => setAllowSkipRequired(event.target.checked)}
                          disabled={importApplying}
                        />
                        Proceed and skip rows missing required fields
                      </label>
                    </div>
                  )}

                  {importPreview.errors.length > 0 && (
                    <div className="rounded-2xl border border-[color:var(--line)] px-4 py-3 text-sm">
                      <div className="text-xs text-[color:var(--muted)]">Validation issues</div>
                      <ul className="mt-2 space-y-1 text-xs text-[color:var(--muted)]">
                        {importPreview.errors.slice(0, 5).map((error, index) => (
                          <li key={`${error.row}-${index}`}>
                            Row {error.row}: {error.reason}
                          </li>
                        ))}
                        {importPreview.errors.length > 5 && (
                          <li>+{importPreview.errors.length - 5} more</li>
                        )}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[color:var(--line)] px-6 py-4">
              <div className="text-xs text-[color:var(--muted)]">
                {importStep === 1
                  ? 'Choose the workbook and sheet to import.'
                  : importStep === 2
                    ? 'Map Excel columns to module fields.'
                    : 'Confirm how to apply the import.'}
              </div>
              <div className="flex items-center gap-2">
                {importStep > 1 && (
                  <button
                    type="button"
                    onClick={() => setImportStep((prev) => Math.max(1, prev - 1))}
                    className="ghost-button"
                    disabled={importingFile || importApplying}
                  >
                    Back
                  </button>
                )}
                {importStep < 3 ? (
                  <button
                    type="button"
                    onClick={() => setImportStep((prev) => Math.min(3, prev + 1))}
                    className="primary-button"
                    disabled={
                      importingFile ||
                      importApplying ||
                      (importStep === 1 && (!importWorkbook || !selectedSheet))
                    }
                  >
                    {importingFile && <span className="spinner spinner-sm" aria-hidden="true" />}
                    {importingFile ? 'Loading...' : 'Next'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleImportConfirm}
                    className="primary-button"
                    disabled={
                      importApplying ||
                      importPreview.imported === 0 ||
                      (requiredUnmapped.length > 0 && !allowSkipRequired)
                    }
                  >
                    {importApplying && <span className="spinner spinner-sm" aria-hidden="true" />}
                    {importApplying ? 'Importing...' : 'Import'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
