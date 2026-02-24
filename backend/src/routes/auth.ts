import { Router } from 'express'
import { randomUUID } from 'crypto'
import bcrypt from 'bcryptjs'
import pool from '../db.js'
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise'
import { requireAuth, signAccessToken } from '../middleware/auth.js'

type UserRow = RowDataPacket & {
  id: string
  id_number: string
  name: string
  rank_short: string
  rank_full: string
  email: string | null
  phone: string | null
  role: string | null
  birth_date: string | null
  password_hash: string
}

const getRankId = async (shortLabel: string) => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM ranks WHERE short_label = ? LIMIT 1',
    [shortLabel],
  )
  if (rows.length > 0) return rows[0].id as number
  return null
}

const getSalutationIds = async (shortLabels: string[]) => {
  if (shortLabels.length === 0) return new Map<string, number>()
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT id, short_label FROM salutations WHERE short_label IN (?)',
    [shortLabels],
  )
  return new Map(rows.map((row) => [row.short_label as string, row.id as number]))
}

const getUserSalutations = async (userId: string) => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT s.short_label, s.full_label
     FROM salutations s
     JOIN user_salutations us ON us.salutation_id = s.id
     WHERE us.user_id = ?
     ORDER BY s.short_label ASC`,
    [userId],
  )
  return rows.map((row) => ({
    shortLabel: row.short_label as string,
    fullLabel: row.full_label as string,
  }))
}

const router = Router()

const logAuthError = (scope: string, error: unknown) => {
  console.error(`[auth:${scope}]`, error)
}

const userSelect =
  `SELECT u.id, u.id_number, u.name, r.short_label AS rank_short, r.full_label AS rank_full,` +
  ` u.email, u.phone, u.role, u.birth_date, u.password_hash` +
  ` FROM users u` +
  ` JOIN ranks r ON u.rank_id = r.id`

const formatUser = (user: UserRow, salutations: { shortLabel: string; fullLabel: string }[]) => ({
  id: user.id,
  idNumber: user.id_number,
  name: user.name,
  rank: user.rank_short,
  rankFull: user.rank_full,
  salutations,
  email: user.email ?? '',
  phone: user.phone ?? '',
  role: user.role ?? undefined,
  birthDate: user.birth_date ?? undefined,
})

router.post('/login', async (req, res) => {
  try {
    const { idNumber, password } = req.body as { idNumber?: string; password?: string }
    if (!idNumber || !password) {
      return res.status(400).json({ ok: false, error: 'ID number and password are required.' })
    }

    const [rows] = await pool.query<UserRow[]>(
      `${userSelect} WHERE u.id_number = ? LIMIT 1`,
      [idNumber],
    )
    const user = rows[0]
    if (!user) {
      return res.status(401).json({ ok: false, error: 'ID number not found.' })
    }

    const match = await bcrypt.compare(password, user.password_hash)
    if (!match) {
      return res.status(401).json({ ok: false, error: 'Incorrect password.' })
    }

    const salutations = await getUserSalutations(user.id)
    const token = signAccessToken(user.id)
    return res.json({ ok: true, user: formatUser(user, salutations), token })
  } catch (error) {
    logAuthError('login', error)
    return res.status(500).json({ ok: false, error: 'Failed to login.' })
  }
})

router.post('/register', async (req, res) => {
  try {
    const {
      idNumber,
      name,
      rank,
      email,
      phone,
      password,
      salutationShorts,
    } = req.body as {
      idNumber?: string
      name?: string
      rank?: string
      email?: string
      phone?: string
      password?: string
      salutationShorts?: string[]
    }

    if (!idNumber || !name || !rank || !password) {
      return res.status(400).json({ ok: false, error: 'Required fields are missing.' })
    }

    const [existingId] = await pool.query<UserRow[]>(
      'SELECT id FROM users WHERE id_number = ? LIMIT 1',
      [idNumber],
    )
    if (existingId.length > 0) {
      return res.status(409).json({ ok: false, error: 'ID number already registered.' })
    }

    if (email) {
      const [existingEmail] = await pool.query<UserRow[]>(
        'SELECT id FROM users WHERE email = ? LIMIT 1',
        [email],
      )
      if (existingEmail.length > 0) {
        return res.status(409).json({ ok: false, error: 'Email already registered.' })
      }
    }

    const passwordHash = await bcrypt.hash(password, 10)
    const rankId = await getRankId(rank)
    if (!rankId) {
      return res.status(400).json({ ok: false, error: 'Rank not found.' })
    }
    const uniqueSalutations = Array.isArray(salutationShorts)
      ? Array.from(new Set(salutationShorts.map((item) => String(item).trim()).filter(Boolean)))
      : []
    const salutationMap = await getSalutationIds(uniqueSalutations)
    if (uniqueSalutations.length !== salutationMap.size) {
      return res.status(400).json({ ok: false, error: 'Salutation not found.' })
    }
    const id = randomUUID()
    await pool.query(
      `INSERT INTO users (id, id_number, rank_id, name, email, phone, password_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, idNumber, rankId, name, email ?? null, phone ?? null, passwordHash],
    )

    for (const salutation of uniqueSalutations) {
      const salutationId = salutationMap.get(salutation)
      if (!salutationId) continue
      await pool.query(
        'INSERT INTO user_salutations (user_id, salutation_id) VALUES (?, ?)',
        [id, salutationId],
      )
    }

    const salutations = await getUserSalutations(id)
    const token = signAccessToken(id)
    return res.status(201).json({
      ok: true,
      user: {
        id,
        idNumber,
        name,
        rank,
        salutations,
        email: email ?? '',
        phone: phone ?? '',
      },
      token,
    })
  } catch (error) {
    logAuthError('register', error)
    return res.status(500).json({ ok: false, error: 'Failed to register.' })
  }
})

router.get('/me', requireAuth, async (req, res) => {
  try {
    const userId = (req as { userId?: string }).userId
    if (!userId) {
      return res.status(401).json({ ok: false, error: 'Unauthorized.' })
    }
    const [rows] = await pool.query<UserRow[]>(`${userSelect} WHERE u.id = ? LIMIT 1`, [userId])
    const user = rows[0]
    if (!user) {
      return res.status(404).json({ ok: false, error: 'User not found.' })
    }
    const salutations = await getUserSalutations(user.id)
    return res.json({ ok: true, user: formatUser(user, salutations) })
  } catch (error) {
    logAuthError('me:get', error)
    return res.status(500).json({ ok: false, error: 'Failed to load session.' })
  }
})

router.put('/me', requireAuth, async (req, res) => {
  try {
    const userId = (req as { userId?: string }).userId
    if (!userId) {
      return res.status(401).json({ ok: false, error: 'Unauthorized.' })
    }

    const { name, email, phone } = req.body as {
      name?: string
      email?: string
      phone?: string
      rank?: string
      salutationShorts?: string[]
      idNumber?: string
      role?: string
      birthDate?: string
    }

    const updates: string[] = []
    const values: (string | number | null)[] = []
    let updatedSalutations = false

    if (name !== undefined) {
      const trimmed = name.trim()
      if (!trimmed) {
        return res.status(400).json({ ok: false, error: 'Name is required.' })
      }
      updates.push('name = ?')
      values.push(trimmed)
    }

    if (email !== undefined) {
      const trimmed = email.trim()
      if (trimmed) {
        const [existing] = await pool.query<UserRow[]>(
          'SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1',
          [trimmed, userId],
        )
        if (existing.length > 0) {
          return res.status(409).json({ ok: false, error: 'Email already registered.' })
        }
      }
      updates.push('email = ?')
      values.push(trimmed || null)
    }

    if (phone !== undefined) {
      updates.push('phone = ?')
      values.push(phone.trim() || null)
    }

    if (req.body.idNumber !== undefined) {
      const trimmed = String(req.body.idNumber).trim()
      if (!trimmed) {
        return res.status(400).json({ ok: false, error: 'ID number is required.' })
      }
      const [existing] = await pool.query<UserRow[]>(
        'SELECT id FROM users WHERE id_number = ? AND id <> ? LIMIT 1',
        [trimmed, userId],
      )
      if (existing.length > 0) {
        return res.status(409).json({ ok: false, error: 'ID number already registered.' })
      }
      updates.push('id_number = ?')
      values.push(trimmed)
    }

    if (req.body.rank !== undefined) {
      const trimmed = String(req.body.rank).trim()
      if (!trimmed) {
        return res.status(400).json({ ok: false, error: 'Rank is required.' })
      }
      const rankId = await getRankId(trimmed)
      if (!rankId) {
        return res.status(400).json({ ok: false, error: 'Rank not found.' })
      }
      updates.push('rank_id = ?')
      values.push(rankId)
    }

    if (req.body.salutationShorts !== undefined) {
      const list: string[] = Array.isArray(req.body.salutationShorts)
        ? req.body.salutationShorts
            .map((item: unknown) => String(item).trim())
            .filter(Boolean)
        : []
      const unique = Array.from(new Set<string>(list))
      if (unique.length > 0) {
        const salutationMap = await getSalutationIds(unique)
        if (salutationMap.size !== unique.length) {
          return res.status(400).json({ ok: false, error: 'Salutation not found.' })
        }
        await pool.query('DELETE FROM user_salutations WHERE user_id = ?', [userId])
        for (const shortLabel of unique) {
          const salutationId = salutationMap.get(shortLabel)
          if (!salutationId) continue
          await pool.query(
            'INSERT INTO user_salutations (user_id, salutation_id) VALUES (?, ?)',
            [userId, salutationId],
          )
        }
      } else {
        await pool.query('DELETE FROM user_salutations WHERE user_id = ?', [userId])
      }
      updatedSalutations = true
    }

    if (req.body.role !== undefined) {
      const trimmed = String(req.body.role).trim()
      updates.push('role = ?')
      values.push(trimmed || null)
    }

    if (req.body.birthDate !== undefined) {
      const trimmed = String(req.body.birthDate).trim()
      updates.push('birth_date = ?')
      values.push(trimmed || null)
    }

    if (updates.length === 0 && !updatedSalutations) {
      return res.status(400).json({ ok: false, error: 'Nothing to update.' })
    }

    if (updates.length > 0) {
      values.push(userId)
      await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, values)
    }

    const [rows] = await pool.query<UserRow[]>(`${userSelect} WHERE u.id = ? LIMIT 1`, [userId])
    const user = rows[0]
    if (!user) {
      return res.status(404).json({ ok: false, error: 'User not found.' })
    }
    const salutations = await getUserSalutations(user.id)
    return res.json({ ok: true, user: formatUser(user, salutations) })
  } catch (error) {
    logAuthError('me:update', error)
    return res.status(500).json({ ok: false, error: 'Failed to update profile.' })
  }
})

export default router
