import { Router } from 'express'
import { randomUUID } from 'crypto'
import type { RowDataPacket, ResultSetHeader } from 'mysql2/promise'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.js'

type ReportTypeRow = RowDataPacket & {
  id: string
  name: string
  status: 'draft' | 'published'
  definition: unknown
  chart_defaults: unknown
  yearly_chart_defaults: unknown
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

const mapReportType = (row: ReportTypeRow) => ({
  id: row.id,
  name: row.name,
  status: row.status,
  definition: parseJson(row.definition),
  chartDefaults: parseJson(row.chart_defaults),
  yearlyChartDefaults: parseJson(row.yearly_chart_defaults),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

const router = Router()

router.use(requireAuth)

router.get('/', async (_req, res) => {
  try {
    const [rows] = await pool.query<ReportTypeRow[]>(
      'SELECT id, name, status, definition, chart_defaults, yearly_chart_defaults, created_at, updated_at FROM report_types ORDER BY updated_at DESC',
    )
    return res.json({ ok: true, items: rows.map(mapReportType) })
  } catch {
    return res.status(500).json({ ok: false, error: 'Failed to load report types.' })
  }
})

router.post('/', async (req, res) => {
  try {
    const { id, name, status, definition, chartDefaults, yearlyChartDefaults } = req.body as {
      id?: string
      name?: string
      status?: 'draft' | 'published'
      definition?: unknown
      chartDefaults?: unknown
      yearlyChartDefaults?: unknown
    }

    if (!name || !definition) {
      return res.status(400).json({ ok: false, error: 'Name and definition are required.' })
    }

    const reportTypeId = id ?? randomUUID()
    await pool.query<ResultSetHeader>(
      `INSERT INTO report_types (id, name, status, definition, chart_defaults, yearly_chart_defaults)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        reportTypeId,
        name.trim(),
        status ?? 'draft',
        JSON.stringify(definition),
        chartDefaults ? JSON.stringify(chartDefaults) : null,
        yearlyChartDefaults ? JSON.stringify(yearlyChartDefaults) : null,
      ],
    )

    const [rows] = await pool.query<ReportTypeRow[]>(
      'SELECT id, name, status, definition, chart_defaults, yearly_chart_defaults, created_at, updated_at FROM report_types WHERE id = ? LIMIT 1',
      [reportTypeId],
    )
    const created = rows[0]
    return res.status(201).json({ ok: true, item: created ? mapReportType(created) : null })
  } catch {
    return res.status(500).json({ ok: false, error: 'Failed to create report type.' })
  }
})

router.put('/:id', async (req, res) => {
  try {
    const reportTypeId = req.params.id
    const { name, status, definition, chartDefaults, yearlyChartDefaults } = req.body as {
      name?: string
      status?: 'draft' | 'published'
      definition?: unknown
      chartDefaults?: unknown
      yearlyChartDefaults?: unknown
    }

    if (!name || !definition) {
      return res.status(400).json({ ok: false, error: 'Name and definition are required.' })
    }

    await pool.query<ResultSetHeader>(
      `UPDATE report_types
       SET name = ?, status = ?, definition = ?, chart_defaults = ?, yearly_chart_defaults = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        name.trim(),
        status ?? 'draft',
        JSON.stringify(definition),
        chartDefaults ? JSON.stringify(chartDefaults) : null,
        yearlyChartDefaults ? JSON.stringify(yearlyChartDefaults) : null,
        reportTypeId,
      ],
    )

    const [rows] = await pool.query<ReportTypeRow[]>(
      'SELECT id, name, status, definition, chart_defaults, yearly_chart_defaults, created_at, updated_at FROM report_types WHERE id = ? LIMIT 1',
      [reportTypeId],
    )
    const updated = rows[0]
    if (!updated) {
      return res.status(404).json({ ok: false, error: 'Report type not found.' })
    }
    return res.json({ ok: true, item: mapReportType(updated) })
  } catch {
    return res.status(500).json({ ok: false, error: 'Failed to update report type.' })
  }
})

router.delete('/:id', async (req, res) => {
  try {
    const reportTypeId = req.params.id
    await pool.query<ResultSetHeader>('DELETE FROM report_types WHERE id = ?', [reportTypeId])
    return res.json({ ok: true })
  } catch {
    return res.status(500).json({ ok: false, error: 'Failed to delete report type.' })
  }
})

export default router
