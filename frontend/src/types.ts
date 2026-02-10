export type ReportTypeStatus = 'draft' | 'published'
export type ReportStatus = 'draft' | 'submitted'
export type PeriodKind = 'monthly' | 'yearly'

export type ColumnType = 'text' | 'number' | 'date' | 'notes' | 'percent'

export interface HeaderGroup {
  id: string
  label: string
  columns: ColumnDef[]
}

export interface ColumnDef {
  id: string
  label: string
  type: ColumnType
  required: boolean
  aggregatable: boolean
  chartable?: boolean
  displayAsPercent?: boolean
  groupId?: string
  percentOf?: string
  calculation?: {
    kind: 'sum'
    sourceColumnIds: string[]
  }
}

export interface ReportDefinition {
  groups: HeaderGroup[]
  standaloneColumns: ColumnDef[]
}

export interface ReportType {
  id: string
  name: string
  status: ReportTypeStatus
  definition: ReportDefinition
  chartDefaults?: ChartConfig
  yearlyChartDefaults?: YearlyChartConfig
  createdAt: string
  updatedAt: string
}

export interface Period {
  kind: PeriodKind
  month?: number
  year: number
}

export type ReportRow = Record<string, string>

export interface ChartConfig {
  type: 'bar' | 'line' | 'mixed'
  xKey?: string
  yKeys: string[]
  seriesTypes?: Record<string, 'bar' | 'line'>
}

export type YearlyChartType = 'stacked-bar' | 'multi-line'

export interface YearlyChartConfig {
  type: YearlyChartType
  seriesIds: string[]
  aggregations?: Record<string, 'sum'>
  topN?: number | null
}

export interface Report {
  id: string
  reportTypeId: string
  createdBy?: string
  preparedBy?: string
  period: Period
  status: ReportStatus
  rows: ReportRow[]
  chartConfig?: ChartConfig
  createdAt: string
  updatedAt: string
}

export interface User {
  id: string
  idNumber: string
  salutations?: { shortLabel: string; fullLabel: string }[]
  rank: string
  rankFull?: string
  rankRaw?: string
  rankCategory?: string
  rankStatus?: string
  name: string
  role?: string
  phone?: string
  email: string
  birthDate?: string
  password?: string
}

export interface ReportState {
  reportTypes: ReportType[]
  reports: Report[]
  addReportType: (reportType: ReportType) => void
  updateReportType: (id: string, updater: (reportType: ReportType) => ReportType) => void
  deleteReportType: (id: string) => void
  addReport: (report: Report) => void
  updateReport: (id: string, updater: (report: Report) => Report) => void
}
