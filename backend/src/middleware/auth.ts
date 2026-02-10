import type { NextFunction, Request, Response } from 'express'
import jwt, { type Secret, type SignOptions } from 'jsonwebtoken'
import { jwtExpiresIn, jwtSecret } from '../config.js'

const JWT_SECRET: Secret = jwtSecret
const JWT_EXPIRES_IN = jwtExpiresIn as SignOptions['expiresIn']

export const signAccessToken = (userId: string) =>
  jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN })

export const requireAuth = (req: Request, res: Response, next: NextFunction) => {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ ok: false, error: 'Unauthorized.' })
  }

  const token = header.slice(7)
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { sub?: string; id?: string }
    const userId = payload.sub ?? payload.id
    if (!userId) {
      return res.status(401).json({ ok: false, error: 'Unauthorized.' })
    }
    ;(req as { userId?: string }).userId = userId
    return next()
  } catch (error) {
    return res.status(401).json({ ok: false, error: 'Unauthorized.' })
  }
}
