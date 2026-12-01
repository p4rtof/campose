import crypto from 'crypto'
import jwt from 'jsonwebtoken'

const SECRET = process.env.JWT_SECRET ?? 'campose-secret-admin-2026'
const EXPIRES = '7d'

export function signToken(payload: object) {
  return jwt.sign(payload, SECRET, { expiresIn: EXPIRES })
}

export function verifyToken(token: string): { adminId: number; role: string } {
  return jwt.verify(token, SECRET) as { adminId: number; role: string }
}

export function signBookingToken(code: string): string {
  return crypto
    .createHmac('sha256', SECRET)
    .update(`booking:${code}`)
    .digest('hex')
    .slice(0, 32)
}

export function verifyBookingToken(code: string, token?: unknown): boolean {
  if (typeof token !== 'string' || !token) return false
  const expected = signBookingToken(code)
  const a = Buffer.from(expected)
  const b = Buffer.from(token)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}
