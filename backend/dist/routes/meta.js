import { Router } from 'express';
import pool from '../db.js';
import { requireAuth } from '../middleware/auth.js';
const router = Router();
router.get('/ranks', requireAuth, async (_req, res) => {
    try {
        const [rows] = await pool.query('SELECT id, short_label, full_label, description FROM ranks ORDER BY short_label ASC');
        return res.json({
            ok: true,
            items: rows.map((row) => ({
                id: row.id,
                shortLabel: row.short_label,
                fullLabel: row.full_label,
                description: row.description ?? undefined,
            })),
        });
    }
    catch (error) {
        return res.status(500).json({ ok: false, error: 'Failed to load ranks.' });
    }
});
router.post('/ranks', requireAuth, async (req, res) => {
    try {
        const shortLabel = String(req.body?.shortLabel ?? '').trim();
        const fullLabel = String(req.body?.fullLabel ?? '').trim();
        const description = String(req.body?.description ?? '').trim();
        if (!shortLabel || !fullLabel) {
            return res.status(400).json({ ok: false, error: 'Short and full labels are required.' });
        }
        const [existing] = await pool.query('SELECT id FROM ranks WHERE LOWER(short_label) = LOWER(?) OR LOWER(full_label) = LOWER(?) LIMIT 1', [shortLabel, fullLabel]);
        if (existing.length > 0) {
            return res.status(409).json({ ok: false, error: 'Rank already exists.' });
        }
        const [result] = await pool.query('INSERT INTO ranks (short_label, full_label, description) VALUES (?, ?, ?)', [shortLabel, fullLabel, description || null]);
        return res.status(201).json({
            ok: true,
            item: { id: result.insertId, shortLabel, fullLabel, description: description || undefined },
        });
    }
    catch (error) {
        return res.status(500).json({ ok: false, error: 'Failed to add rank.' });
    }
});
router.put('/ranks/:id', requireAuth, async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (Number.isNaN(id)) {
            return res.status(400).json({ ok: false, error: 'Invalid rank.' });
        }
        const shortLabel = String(req.body?.shortLabel ?? '').trim();
        const fullLabel = String(req.body?.fullLabel ?? '').trim();
        const description = String(req.body?.description ?? '').trim();
        if (!shortLabel || !fullLabel) {
            return res.status(400).json({ ok: false, error: 'Short and full labels are required.' });
        }
        const [existing] = await pool.query('SELECT id FROM ranks WHERE id <> ? AND (LOWER(short_label) = LOWER(?) OR LOWER(full_label) = LOWER(?)) LIMIT 1', [id, shortLabel, fullLabel]);
        if (existing.length > 0) {
            return res.status(409).json({ ok: false, error: 'Rank already exists.' });
        }
        await pool.query('UPDATE ranks SET short_label = ?, full_label = ?, description = ? WHERE id = ?', [shortLabel, fullLabel, description || null, id]);
        return res.json({
            ok: true,
            item: { id, shortLabel, fullLabel, description: description || undefined },
        });
    }
    catch (error) {
        return res.status(500).json({ ok: false, error: 'Failed to update rank.' });
    }
});
router.delete('/ranks/:id', requireAuth, async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (Number.isNaN(id)) {
            return res.status(400).json({ ok: false, error: 'Invalid rank.' });
        }
        await pool.query('DELETE FROM ranks WHERE id = ?', [id]);
        return res.json({ ok: true });
    }
    catch (error) {
        return res.status(500).json({ ok: false, error: 'Failed to delete rank.' });
    }
});
router.get('/salutations', requireAuth, async (_req, res) => {
    try {
        const [rows] = await pool.query('SELECT id, short_label, full_label, description FROM salutations ORDER BY short_label ASC');
        return res.json({
            ok: true,
            items: rows.map((row) => ({
                id: row.id,
                shortLabel: row.short_label,
                fullLabel: row.full_label,
                description: row.description ?? undefined,
            })),
        });
    }
    catch (error) {
        return res.status(500).json({ ok: false, error: 'Failed to load salutations.' });
    }
});
router.post('/salutations', requireAuth, async (req, res) => {
    try {
        const shortLabel = String(req.body?.shortLabel ?? '').trim();
        const fullLabel = String(req.body?.fullLabel ?? '').trim();
        const description = String(req.body?.description ?? '').trim();
        if (!shortLabel || !fullLabel) {
            return res.status(400).json({ ok: false, error: 'Short and full labels are required.' });
        }
        const [existing] = await pool.query('SELECT id FROM salutations WHERE LOWER(short_label) = LOWER(?) OR LOWER(full_label) = LOWER(?) LIMIT 1', [shortLabel, fullLabel]);
        if (existing.length > 0) {
            return res.status(409).json({ ok: false, error: 'Salutation already exists.' });
        }
        const [result] = await pool.query('INSERT INTO salutations (short_label, full_label, description) VALUES (?, ?, ?)', [shortLabel, fullLabel, description || null]);
        return res.status(201).json({
            ok: true,
            item: { id: result.insertId, shortLabel, fullLabel, description: description || undefined },
        });
    }
    catch (error) {
        return res.status(500).json({ ok: false, error: 'Failed to add salutation.' });
    }
});
router.put('/salutations/:id', requireAuth, async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (Number.isNaN(id)) {
            return res.status(400).json({ ok: false, error: 'Invalid salutation.' });
        }
        const shortLabel = String(req.body?.shortLabel ?? '').trim();
        const fullLabel = String(req.body?.fullLabel ?? '').trim();
        const description = String(req.body?.description ?? '').trim();
        if (!shortLabel || !fullLabel) {
            return res.status(400).json({ ok: false, error: 'Short and full labels are required.' });
        }
        const [existing] = await pool.query('SELECT id FROM salutations WHERE id <> ? AND (LOWER(short_label) = LOWER(?) OR LOWER(full_label) = LOWER(?)) LIMIT 1', [id, shortLabel, fullLabel]);
        if (existing.length > 0) {
            return res.status(409).json({ ok: false, error: 'Salutation already exists.' });
        }
        await pool.query('UPDATE salutations SET short_label = ?, full_label = ?, description = ? WHERE id = ?', [shortLabel, fullLabel, description || null, id]);
        return res.json({
            ok: true,
            item: { id, shortLabel, fullLabel, description: description || undefined },
        });
    }
    catch (error) {
        return res.status(500).json({ ok: false, error: 'Failed to update salutation.' });
    }
});
router.delete('/salutations/:id', requireAuth, async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (Number.isNaN(id)) {
            return res.status(400).json({ ok: false, error: 'Invalid salutation.' });
        }
        await pool.query('DELETE FROM salutations WHERE id = ?', [id]);
        return res.json({ ok: true });
    }
    catch (error) {
        return res.status(500).json({ ok: false, error: 'Failed to delete salutation.' });
    }
});
export default router;
