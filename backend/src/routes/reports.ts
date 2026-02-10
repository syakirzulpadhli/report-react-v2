import { Router } from 'express'
import { randomUUID } from 'crypto'
import type { RowDataPacket, ResultSetHeader } from 'mysql2/promise'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.js'

type ReportRow = RowDataPacket & {
  id: string
  report_type_id: string
  created_by: string
  prepared_by?: string | null
  period_kind: 'monthly' | 'yearly'
  period_month: number | null
  period_year: number
  status: 'draft' | 'submitted'
  rows_json: unknown
  chart_config_json: unknown
  created_at: string
  updated_at: string
}

const parseJson = (value: unknown) => {
  if (value === null || value === undefined) return undefined
  if (typeof value === 'string') {
    try {
      return JSON.parse(value)
    } catch {
      return value
    }
  }
  if (Buffer.isBuffer(value)) {
    try {
      return JSON.parse(value.toString('utf-8'))
    } catch {
      return value.toString('utf-8')
    }
  }
  return value
}

const mapReport = (row: ReportRow) => ({
  id: row.id,
  reportTypeId: row.report_type_id,
  createdBy: row.created_by,
  preparedBy: row.prepared_by ?? undefined,
  period: {
    kind: row.period_kind,
    month: row.period_month ?? undefined,
    year: row.period_year,
  },
  status: row.status,
  rows: parseJson(row.rows_json) ?? [],
  chartConfig: parseJson(row.chart_config_json),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

const router = Router()

router.use(requireAuth)

router.get('/', async (req, res) => {
  try {
    const { reportTypeId, status } = req.query as { reportTypeId?: string; status?: string }
    const where: string[] = []
    const params: string[] = []
    if (reportTypeId) {
      where.push('report_type_id = ?')
      params.push(reportTypeId)
    }
    if (status === 'draft' || status === 'submitted') {
      where.push('status = ?')
      params.push(status)
    }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
    const [rows] = await pool.query<ReportRow[]>(
      `SELECT r.id, r.report_type_id, r.created_by,
              TRIM(CONCAT_WS(' ',
                rk.short_label,
                GROUP_CONCAT(s.short_label ORDER BY s.short_label SEPARATOR ' '),
                u.name
              )) AS prepared_by,
              r.period_kind, r.period_month, r.period_year, r.status,
              r.rows_json, r.chart_config_json, r.created_at, r.updated_at
       FROM reports r
       LEFT JOIN users u ON u.id = r.created_by
       LEFT JOIN ranks rk ON rk.id = u.rank_id
       LEFT JOIN user_salutations us ON us.user_id = u.id
       LEFT JOIN salutations s ON s.id = us.salutation_id
       ${clause}
       GROUP BY r.id
       ORDER BY r.updated_at DESC`,
      params,
    )
    return res.json({ ok: true, items: rows.map(mapReport) })
  } catch {
    return res.status(500).json({ ok: false, error: 'Failed to load reports.' })
  }
})

router.post('/', async (req, res) => {
  try {
    const { id, reportTypeId, period, status, rows, chartConfig } = req.body as {
      id?: string
      reportTypeId?: string
      period?: { kind?: 'monthly' | 'yearly'; month?: number; year?: number }
      status?: 'draft' | 'submitted'
      rows?: unknown
      chartConfig?: unknown
    }

    if (!reportTypeId || !period?.kind || !period?.year) {
      return res.status(400).json({ ok: false, error: 'Report type and period are required.' })
    }

    if (period.kind === 'monthly' && !period.month) {
      return res.status(400).json({ ok: false, error: 'Monthly period requires a month.' })
    }

    const userId = (req as { userId?: string }).userId
    if (!userId) {
      return res.status(401).json({ ok: false, error: 'Unauthorized.' })
    }

    if (period.kind === 'monthly') {
      const [existing] = await pool.query<RowDataPacket[]>(
        `SELECT id FROM reports
         WHERE report_type_id = ? AND period_kind = 'monthly' AND period_year = ? AND period_month = ?
         LIMIT 1`,
        [reportTypeId, period.year, period.month ?? null],
      )
      if (existing.length > 0) {
        return res
          .status(409)
          .json({ ok: false, error: 'Report for this month already exists.' })
      }
    }

    const reportId = id ?? randomUUID()
    await pool.query<ResultSetHeader>(
      `INSERT INTO reports (id, report_type_id, created_by, period_kind, period_month, period_year, status, rows_json, chart_config_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        reportId,
        reportTypeId,
        userId,
        period.kind,
        period.kind === 'monthly' ? period.month ?? null : null,
        period.year,
        status ?? 'draft',
        JSON.stringify(rows ?? []),
        chartConfig ? JSON.stringify(chartConfig) : null,
      ],
    )

    const [rowsResult] = await pool.query<ReportRow[]>(
      `SELECT r.id, r.report_type_id, r.created_by,
              TRIM(CONCAT_WS(' ',
                rk.short_label,
                GROUP_CONCAT(s.short_label ORDER BY s.short_label SEPARATOR ' '),
                u.name
              )) AS prepared_by,
              r.period_kind, r.period_month, r.period_year, r.status,
              r.rows_json, r.chart_config_json, r.created_at, r.updated_at
       FROM reports r
       LEFT JOIN users u ON u.id = r.created_by
       LEFT JOIN ranks rk ON rk.id = u.rank_id
       LEFT JOIN user_salutations us ON us.user_id = u.id
       LEFT JOIN salutations s ON s.id = us.salutation_id
       WHERE r.id = ?
       GROUP BY r.id
       LIMIT 1`,
      [reportId],
    )
    const created = rowsResult[0]
    return res.status(201).json({ ok: true, item: created ? mapReport(created) : null })
  } catch {
    return res.status(500).json({ ok: false, error: 'Failed to create report.' })
  }
})

router.put('/:id', async (req, res) => {
  try {
    const reportId = req.params.id
    const { reportTypeId, period, status, rows, chartConfig } = req.body as {
      reportTypeId?: string
      period?: { kind?: 'monthly' | 'yearly'; month?: number; year?: number }
      status?: 'draft' | 'submitted'
      rows?: unknown
      chartConfig?: unknown
    }

    if (!reportTypeId || !period?.kind || !period?.year) {
      return res.status(400).json({ ok: false, error: 'Report type and period are required.' })
    }

    if (period.kind === 'monthly' && !period.month) {
      return res.status(400).json({ ok: false, error: 'Monthly period requires a month.' })
    }

    if (period.kind === 'monthly') {
      const [existing] = await pool.query<RowDataPacket[]>(
        `SELECT id FROM reports
         WHERE report_type_id = ? AND period_kind = 'monthly' AND period_year = ? AND period_month = ? AND id <> ?
         LIMIT 1`,
        [reportTypeId, period.year, period.month ?? null, reportId],
      )
      if (existing.length > 0) {
        return res
          .status(409)
          .json({ ok: false, error: 'Report for this month already exists.' })
      }
    }

    await pool.query<ResultSetHeader>(
      `UPDATE reports
       SET report_type_id = ?, period_kind = ?, period_month = ?, period_year = ?, status = ?,
           rows_json = ?, chart_config_json = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        reportTypeId,
        period.kind,
        period.kind === 'monthly' ? period.month ?? null : null,
        period.year,
        status ?? 'draft',
        JSON.stringify(rows ?? []),
        chartConfig ? JSON.stringify(chartConfig) : null,
        reportId,
      ],
    )

    const [rowsResult] = await pool.query<ReportRow[]>(
      `SELECT r.id, r.report_type_id, r.created_by,
              TRIM(CONCAT_WS(' ',
                rk.short_label,
                GROUP_CONCAT(s.short_label ORDER BY s.short_label SEPARATOR ' '),
                u.name
              )) AS prepared_by,
              r.period_kind, r.period_month, r.period_year, r.status,
              r.rows_json, r.chart_config_json, r.created_at, r.updated_at
       FROM reports r
       LEFT JOIN users u ON u.id = r.created_by
       LEFT JOIN ranks rk ON rk.id = u.rank_id
       LEFT JOIN user_salutations us ON us.user_id = u.id
       LEFT JOIN salutations s ON s.id = us.salutation_id
       WHERE r.id = ?
       GROUP BY r.id
       LIMIT 1`,
      [reportId],
    )
    const updated = rowsResult[0]
    if (!updated) {
      return res.status(404).json({ ok: false, error: 'Report not found.' })
    }
    return res.json({ ok: true, item: mapReport(updated) })
  } catch {
    return res.status(500).json({ ok: false, error: 'Failed to update report.' })
  }
})

router.delete('/:id', async (req, res) => {
  try {
    const reportId = req.params.id
    await pool.query<ResultSetHeader>('DELETE FROM reports WHERE id = ?', [reportId])
    return res.json({ ok: true })
  } catch {
    return res.status(500).json({ ok: false, error: 'Failed to delete report.' })
  }
})

export default router
