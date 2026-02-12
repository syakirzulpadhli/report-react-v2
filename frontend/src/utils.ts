import { ColumnDef, HeaderGroup, Period, Report, ReportDefinition, ReportRow } from './types'

export const createId = () => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `id_${Math.random().toString(36).slice(2, 10)}`
}

export const nowIso = () => new Date().toISOString()

export const isPercentColumn = (column: ColumnDef) =>
  column.displayAsPercent === true || column.type === 'percent'

const getPercentCandidates = (columns: ColumnDef[]) =>
  columns.filter(
    (column) =>
      column.type === 'number' && !column.calculation && !isPercentColumn(column),
  )

export const sanitizePercentReferences = (
  definition: ReportDefinition,
): ReportDefinition => {
  const sanitizeColumns = (columns: ColumnDef[]) => {
    const candidates = getPercentCandidates(columns)
    return columns.map((column) => {
      if (!isPercentColumn(column)) return column
      if (candidates.length === 0) {
        return column.percentOf ? { ...column, percentOf: undefined } : column
      }
      if (column.percentOf && candidates.some((item) => item.id === column.percentOf)) {
        return column
      }
      if (candidates.length === 1) {
        return { ...column, percentOf: candidates[0].id }
      }
      return column.percentOf ? { ...column, percentOf: undefined } : column
    })
  }

  return {
    ...definition,
    standaloneColumns: sanitizeColumns(definition.standaloneColumns),
    groups: definition.groups.map((group) => ({
      ...group,
      columns: sanitizeColumns(group.columns),
    })),
  }
}

export const formatPeriod = (period: Period) => {
  if (period.kind === 'yearly') {
    return `${period.year}`
  }
  const month = new Date(0, (period.month ?? 1) - 1).toLocaleString('en-US', { month: 'short' })
  return `${month} ${period.year}`
}

type LegacyReportDefinition = {
  groups: HeaderGroup[]
  columns: ColumnDef[]
}

export const normalizeDefinition = (
  definition: ReportDefinition | LegacyReportDefinition,
): ReportDefinition => {
  const normalizeColumn = (column: ColumnDef, groupId?: string): ColumnDef => {
    const isPercent = isPercentColumn(column)
    const next: ColumnDef = {
      ...column,
      type: column.type === 'percent' ? 'number' : column.type,
      displayAsPercent: isPercent,
      groupId,
    }
    if (next.displayAsPercent) {
      next.aggregatable = false
      next.required = false
    }
    return next
  }
  if ('standaloneColumns' in definition) {
    const normalized = {
      groups: definition.groups.map((group) => ({
        ...group,
        columns: (group.columns ?? []).map((column) => normalizeColumn(column, group.id)),
      })),
      standaloneColumns: (definition.standaloneColumns ?? []).map((column) =>
        normalizeColumn(column, undefined),
      ),
    }
    return sanitizePercentReferences(normalized)
  }
  const groups: HeaderGroup[] = definition.groups.map((group) => ({
    ...group,
    columns: [] as ColumnDef[],
  }))
  const groupMap = new Map(groups.map((group) => [group.id, group]))
  const standaloneColumns: ColumnDef[] = []
  definition.columns.forEach((column) => {
    const groupId = column.groupId
    if (groupId && groupMap.has(groupId)) {
      groupMap.get(groupId)?.columns.push(normalizeColumn(column, groupId))
    } else {
      standaloneColumns.push(normalizeColumn(column, undefined))
    }
  })
  return sanitizePercentReferences({ groups, standaloneColumns })
}

export const getFlattenedColumns = (
  definition: ReportDefinition | LegacyReportDefinition,
) => {
  const normalized = normalizeDefinition(definition)
  return [
    ...normalized.standaloneColumns,
    ...normalized.groups.flatMap((group) => group.columns),
  ]
}

export const buildColumnLabelMap = (
  definition: ReportDefinition | LegacyReportDefinition,
) => {
  const normalized = normalizeDefinition(definition)
  const map = new Map<string, string>()
  normalized.standaloneColumns.forEach((column) => {
    map.set(column.id, column.label)
  })
  normalized.groups.forEach((group) => {
    const prefix = group.label.trim()
    group.columns.forEach((column) => {
      map.set(
        column.id,
        prefix ? `${prefix} - ${column.label}` : column.label,
      )
    })
  })
  return map
}

export const createEmptyRow = (definition: ReportDefinition): ReportRow => {
  return getFlattenedColumns(definition).reduce<ReportRow>((acc, column) => {
    acc[column.id] = ''
    return acc
  }, {})
}

export const buildGroupSegments = (
  definition: ReportDefinition | LegacyReportDefinition,
) => {
  const normalized = normalizeDefinition(definition)
  if (normalized.groups.length === 0) {
    return []
  }
  return normalized.groups
    .filter((group) => group.columns.length > 0)
    .map((group) => ({
      id: group.id,
      label: group.label,
      span: group.columns.length,
    }))
}

export const sumColumn = (rows: ReportRow[], column: ColumnDef) => {
  if (column.type !== 'number') {
    return 0
  }
  return rows.reduce((total, row) => {
    const value = Number(row[column.id] ?? 0)
    return total + (Number.isFinite(value) ? value : 0)
  }, 0)
}

export const computePercentValue = (
  rows: ReportRow[],
  row: ReportRow,
  column: ColumnDef,
) => {
  if (!isPercentColumn(column)) {
    return 0
  }
  if (!column.percentOf) {
    return 0
  }
  const total = rows.reduce((sum, item) => {
    const value = Number(item[column.percentOf as string] ?? 0)
    return sum + (Number.isFinite(value) ? value : 0)
  }, 0)
  if (total === 0) return 0
  const current = Number(row[column.percentOf] ?? 0)
  if (!Number.isFinite(current)) return 0
  return (current / total) * 100
}

export const toNumber = (value: unknown) => {
  const num = Number(value)
  return Number.isFinite(num) ? num : 0
}

export const computeRowSum = (row: ReportRow, columnIds: string[]) => {
  return columnIds.reduce((sum, id) => sum + toNumber(row[id]), 0)
}

export type TimeGranularityKey = 'monthly' | 'yearly'

export type TimeSeriesOptions = {
  year?: number
}

export type TimeGranularity = {
  key: TimeGranularityKey
  label: string
  supportsYearFilter?: boolean
  getAvailableYears?: (reports: Report[]) => number[]
  getBucketKey: (report: Report, options: TimeSeriesOptions) => string | null
  getBuckets: (reports: Report[], options: TimeSeriesOptions) => string[]
  getBucketLabel: (bucketKey: string, options: TimeSeriesOptions) => string
  getBucketSortValue: (bucketKey: string) => number
}

const monthLabel = (month: number) =>
  new Date(0, month - 1).toLocaleString('en-US', { month: 'short' })

export const TIME_GRANULARITIES: Record<TimeGranularityKey, TimeGranularity> = {
  monthly: {
    key: 'monthly',
    label: 'Monthly',
    supportsYearFilter: true,
    getAvailableYears: (reports) => {
      const years = Array.from(
        new Set(
          reports
            .filter((report) => report.period.kind === 'monthly')
            .map((report) => report.period.year),
        ),
      )
      return years.sort((a, b) => a - b)
    },
    getBucketKey: (report, options) => {
      if (report.period.kind !== 'monthly') return null
      if (!options.year || report.period.year !== options.year) return null
      return report.period.month ? String(report.period.month) : null
    },
    getBuckets: (_reports, options) => {
      if (!options.year) return []
      return Array.from({ length: 12 }, (_, index) => String(index + 1))
    },
    getBucketLabel: (bucketKey) => monthLabel(Number(bucketKey)),
    getBucketSortValue: (bucketKey) => Number(bucketKey),
  },
  yearly: {
    key: 'yearly',
    label: 'Yearly',
    getBucketKey: (report) => {
      if (report.period.kind !== 'yearly') return null
      return String(report.period.year)
    },
    getBuckets: (reports) => {
      const years = Array.from(
        new Set(
          reports
            .filter((report) => report.period.kind === 'yearly')
            .map((report) => report.period.year),
        ),
      )
      return years.sort((a, b) => a - b).map((year) => String(year))
    },
    getBucketLabel: (bucketKey) => bucketKey,
    getBucketSortValue: (bucketKey) => Number(bucketKey),
  },
}

export const getReportMetricValue = (rows: ReportRow[], column: ColumnDef) => {
  if (isPercentColumn(column)) {
    if (rows.length === 0) return 0
    const total = rows.reduce(
      (sum, row) => sum + computePercentValue(rows, row, column),
      0,
    )
    return total / rows.length
  }
  if (column.type !== 'number') return 0
  if (column.calculation?.kind === 'sum') {
    return rows.reduce(
      (sum, row) => sum + computeRowSum(row, column.calculation?.sourceColumnIds ?? []),
      0,
    )
  }
  return sumColumn(rows, column)
}

export type TimeSeriesDatum = {
  bucket: string
  label: string
  [metricId: string]: string | number
}

export const buildTimeSeriesData = ({
  reports,
  columns,
  metricIds,
  granularity,
  options,
}: {
  reports: Report[]
  columns: ColumnDef[]
  metricIds: string[]
  granularity: TimeGranularity
  options: TimeSeriesOptions
}): TimeSeriesDatum[] => {
  const metrics = columns.filter((column) => metricIds.includes(column.id))
  const bucketKeys = granularity.getBuckets(reports, options)
  const bucketIndex = new Map(bucketKeys.map((key, index) => [key, index]))
  const data: TimeSeriesDatum[] = bucketKeys.map((key) => {
    const entry: TimeSeriesDatum = {
      bucket: key,
      label: granularity.getBucketLabel(key, options),
    }
    metrics.forEach((column) => {
      entry[column.id] = 0
    })
    return entry
  })

  const percentCounts = new Map<string, Record<string, number>>()

  reports.forEach((report) => {
    const bucketKey = granularity.getBucketKey(report, options)
    if (!bucketKey) return
    let index = bucketIndex.get(bucketKey)
    if (index === undefined) {
      bucketIndex.set(bucketKey, data.length)
      const entry: TimeSeriesDatum = {
        bucket: bucketKey,
        label: granularity.getBucketLabel(bucketKey, options),
      }
      metrics.forEach((column) => {
        entry[column.id] = 0
      })
      data.push(entry)
      index = data.length - 1
    }
    const row = data[index]
    metrics.forEach((column) => {
      const value = getReportMetricValue(report.rows, column)
      if (isPercentColumn(column)) {
        const counts = percentCounts.get(bucketKey) ?? {}
        counts[column.id] = (counts[column.id] ?? 0) + 1
        percentCounts.set(bucketKey, counts)
        row[column.id] = (row[column.id] as number) + value
        return
      }
      row[column.id] = (row[column.id] as number) + value
    })
  })

  metrics.forEach((column) => {
    if (!isPercentColumn(column)) return
    data.forEach((row) => {
      const counts = percentCounts.get(row.bucket)
      const count = counts?.[column.id] ?? 0
      row[column.id] = count > 0 ? (row[column.id] as number) / count : 0
    })
  })

  return data.sort(
    (a, b) =>
      granularity.getBucketSortValue(a.bucket) -
      granularity.getBucketSortValue(b.bucket),
  )
}

export const downloadSvgAsPng = async (svgElement: SVGSVGElement, filename: string) => {
  const rect = svgElement.getBoundingClientRect()
  const width = rect.width || Number(svgElement.getAttribute('width')) || 0
  const height = rect.height || Number(svgElement.getAttribute('height')) || 0
  if (!width || !height) return

  const cloned = svgElement.cloneNode(true) as SVGSVGElement
  cloned.setAttribute('width', String(width))
  cloned.setAttribute('height', String(height))

  const serializer = new XMLSerializer()
  const svgString = serializer.serializeToString(cloned)
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)

  await new Promise<void>((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      const scale = 2
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(width * scale)
      canvas.height = Math.ceil(height * scale)
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        URL.revokeObjectURL(url)
        reject(new Error('Canvas context unavailable'))
        return
      }
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.scale(scale, scale)
      ctx.drawImage(image, 0, 0, width, height)
      const pngUrl = canvas.toDataURL('image/png')
      const link = document.createElement('a')
      link.href = pngUrl
      link.download = filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      resolve()
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Failed to load SVG'))
    }
    image.src = url
  })
}
