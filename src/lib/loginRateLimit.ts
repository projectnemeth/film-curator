import { createHash } from 'node:crypto'
import { prisma } from './prisma'

export const WINDOW_MS = 15 * 60 * 1000
export const MAX_FAILURES_PER_IP = 5
export const MAX_FAILURES_GLOBAL = 50
export const RETENTION_MS = 24 * 60 * 60 * 1000

/** Storage for login attempts. Prisma in production; in-memory in tests. */
export interface LoginAttemptStore {
  add(ipHash: string, at: Date): Promise<string>
  remove(id: string): Promise<void>
  countSince(since: Date, ipHash?: string): Promise<number>
  clearIp(ipHash: string): Promise<void>
  deleteBefore(before: Date): Promise<void>
}

export const prismaLoginAttemptStore: LoginAttemptStore = {
  async add(ipHash, at) {
    const row = await prisma.loginAttempt.create({ data: { ipHash, createdAt: at }, select: { id: true } })
    return row.id
  },
  async remove(id) {
    await prisma.loginAttempt.deleteMany({ where: { id } })
  },
  countSince(since, ipHash) {
    return prisma.loginAttempt.count({
      where: ipHash ? { ipHash, createdAt: { gte: since } } : { createdAt: { gte: since } },
    })
  },
  async clearIp(ipHash) {
    await prisma.loginAttempt.deleteMany({ where: { ipHash } })
  },
  async deleteBefore(before) {
    await prisma.loginAttempt.deleteMany({ where: { createdAt: { lt: before } } })
  },
}

/**
 * The client IP as Vercel reports it. Vercel sets x-vercel-forwarded-for itself
 * and a client cannot override it; x-forwarded-for is a fallback for other hosts.
 */
export function clientIp(headers: Headers): string {
  const raw = headers.get('x-vercel-forwarded-for') ?? headers.get('x-forwarded-for') ?? ''
  const first = raw.split(',')[0]?.trim()
  return first || 'unknown'
}

/** The IP is stored only as SHA-256(SESSION_SECRET + ip). */
export function hashIp(secret: string, ip: string): string {
  return createHash('sha256').update(secret + ip).digest('hex')
}

export type AttemptTicket = { allowed: true; id: string } | { allowed: false }

/**
 * Failed-login limiter: at most MAX_FAILURES_PER_IP failures per IP and
 * MAX_FAILURES_GLOBAL failures overall in any WINDOW_MS window.
 *
 * Each attempt is recorded *before* the passcode is checked and then counted,
 * so parallel requests cannot all slip past the limit together. A refused
 * attempt removes its own row, so hammering while blocked does not extend the
 * block. A wrong passcode keeps the row (it is a failure); a correct passcode
 * clears every row for that IP.
 */
export function createLoginRateLimiter(store: LoginAttemptStore, now: () => number = Date.now) {
  return {
    async begin(ipHash: string): Promise<AttemptTicket> {
      const current = now()
      try {
        await store.deleteBefore(new Date(current - RETENTION_MS))
      } catch {
        // Cleanup is opportunistic; it must never block a login.
      }

      const id = await store.add(ipHash, new Date(current))
      const since = new Date(current - WINDOW_MS)
      const [forIp, overall] = await Promise.all([
        store.countSince(since, ipHash),
        store.countSince(since),
      ])
      if (forIp > MAX_FAILURES_PER_IP || overall > MAX_FAILURES_GLOBAL) {
        await store.remove(id)
        return { allowed: false }
      }
      return { allowed: true, id }
    },

    /** A correct passcode clears that IP's failures. */
    async succeeded(ipHash: string): Promise<void> {
      await store.clearIp(ipHash)
    },
  }
}

export type LoginRateLimiter = ReturnType<typeof createLoginRateLimiter>
