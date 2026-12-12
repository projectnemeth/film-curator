import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/session', async () => {
  const actual = await vi.importActual<typeof import('@/lib/session')>('@/lib/session')
  return {
    ...actual,
    signSession: vi.fn().mockResolvedValue('signed-session-value'),
  }
})

// The route's default limiter stores attempts through Prisma; back it with memory.
const prismaRows = vi.hoisted(() => [] as { id: string; ipHash: string; createdAt: Date }[])
vi.mock('@/lib/prisma', () => {
  type Where = { id?: string; ipHash?: string; createdAt?: { gte?: Date; lt?: Date } }
  const matches = (r: (typeof prismaRows)[number], w: Where = {}) =>
    (w.id === undefined || r.id === w.id) &&
    (w.ipHash === undefined || r.ipHash === w.ipHash) &&
    (w.createdAt?.gte === undefined || r.createdAt >= w.createdAt.gte) &&
    (w.createdAt?.lt === undefined || r.createdAt < w.createdAt.lt)
  let next = 0
  return {
    prisma: {
      loginAttempt: {
        create: async ({ data }: { data: { ipHash: string; createdAt: Date } }) => {
          const row = { id: `r${next++}`, ...data }
          prismaRows.push(row)
          return { id: row.id }
        },
        count: async ({ where }: { where: Where }) => prismaRows.filter((r) => matches(r, where)).length,
        deleteMany: async ({ where }: { where: Where }) => {
          let count = 0
          for (let i = prismaRows.length - 1; i >= 0; i--) {
            if (matches(prismaRows[i], where)) { prismaRows.splice(i, 1); count++ }
          }
          return { count }
        },
      },
    },
  }
})

import { signSession } from '@/lib/session'
import { createLoginRateLimiter, type LoginAttemptStore } from '@/lib/loginRateLimit'
import { handleLogin, MAX_BODY_BYTES } from '@/lib/loginHandler'
import { memoryLoginAttemptStore } from '@/lib/__tests__/memoryLoginAttemptStore'
import { POST } from '../route'

const ORIGINAL_ENV = { ...process.env }

beforeEach(() => {
  vi.clearAllMocks()
  prismaRows.length = 0
  process.env.FAMILY_PASSCODE = 'correct-horse'
  process.env.SESSION_SECRET = 'test-secret'
})

afterEach(() => {
  process.env = { ...ORIGINAL_ENV }
})

function rawRequest(body: string, headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  })
}

function jsonRequest(body: unknown, ip = '203.0.113.7') {
  return rawRequest(JSON.stringify(body), { 'x-vercel-forwarded-for': ip })
}

function freshLimiter(store: LoginAttemptStore = memoryLoginAttemptStore()) {
  return createLoginRateLimiter(store)
}

describe('POST /api/auth/login', () => {
  it('returns 500 when FAMILY_PASSCODE is unset', async () => {
    delete process.env.FAMILY_PASSCODE
    const res = await POST(jsonRequest({ passcode: 'anything' }))
    expect(res.status).toBe(500)
  })

  it('returns 500 when SESSION_SECRET is unset', async () => {
    delete process.env.SESSION_SECRET
    const res = await POST(jsonRequest({ passcode: 'anything' }))
    expect(res.status).toBe(500)
  })

  it('returns 401 on an incorrect passcode', async () => {
    const res = await POST(jsonRequest({ passcode: 'wrong' }))
    expect(res.status).toBe(401)
    expect(signSession).not.toHaveBeenCalled()
  })

  it('sets a session cookie and returns 200 on the correct passcode', async () => {
    const res = await POST(jsonRequest({ passcode: 'correct-horse' }))
    expect(res.status).toBe(200)
    expect(signSession).toHaveBeenCalledWith('test-secret')
    const cookie = res.cookies.get('familyAuth')
    expect(cookie?.value).toBe('signed-session-value')
    expect(cookie?.httpOnly).toBe(true)
  })

  it('stores only a hash of the IP', async () => {
    await POST(jsonRequest({ passcode: 'wrong' }, '203.0.113.7'))
    expect(prismaRows).toHaveLength(1)
    expect(prismaRows[0].ipHash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(prismaRows)).not.toContain('203.0.113.7')
  })
})

describe('login body validation', () => {
  it.each([
    ['invalid JSON', rawRequest('{"passcode":')],
    ['a JSON array', rawRequest('["correct-horse"]')],
    ['JSON null', rawRequest('null')],
    ['a non-string passcode', rawRequest(JSON.stringify({ passcode: 12345 }))],
    ['a missing passcode', rawRequest('{}')],
    ['a non-JSON content type', rawRequest(JSON.stringify({ passcode: 'correct-horse' }), { 'content-type': 'text/plain' })],
    ['a body over 1 KB', rawRequest(JSON.stringify({ passcode: 'x'.repeat(MAX_BODY_BYTES) }))],
  ])('returns 400 for %s', async (_label, req) => {
    const store = memoryLoginAttemptStore()
    const res = await handleLogin(req, freshLimiter(store))
    expect(res.status).toBe(400)
    expect(store.rows).toHaveLength(0)
    expect(signSession).not.toHaveBeenCalled()
  })

  it('accepts a passcode body right at the size limit', async () => {
    const padding = MAX_BODY_BYTES - JSON.stringify({ passcode: 'correct-horse', p: '' }).length
    const body = JSON.stringify({ passcode: 'correct-horse', p: 'x'.repeat(padding) })
    expect(body.length).toBe(MAX_BODY_BYTES)
    const res = await handleLogin(rawRequest(body), freshLimiter())
    expect(res.status).toBe(200)
  })
})

describe('login rate limiting', () => {
  it('allows 5 wrong passcodes from one IP, then answers 429', async () => {
    const limiter = freshLimiter()
    for (let i = 0; i < 5; i++) {
      expect((await handleLogin(jsonRequest({ passcode: 'wrong' }), limiter)).status).toBe(401)
    }
    const res = await handleLogin(jsonRequest({ passcode: 'wrong' }), limiter)
    expect(res.status).toBe(429)
    expect(res.headers.get('Retry-After')).toBe('900')
    expect((await res.json()).error).toMatch(/wait 15 minutes/)
  })

  it('refuses even the correct passcode while an IP is blocked', async () => {
    const limiter = freshLimiter()
    for (let i = 0; i < 5; i++) await handleLogin(jsonRequest({ passcode: 'wrong' }), limiter)
    const res = await handleLogin(jsonRequest({ passcode: 'correct-horse' }), limiter)
    expect(res.status).toBe(429)
    expect(signSession).not.toHaveBeenCalled()
  })

  it('a correct passcode clears that IP’s failures', async () => {
    const limiter = freshLimiter()
    for (let i = 0; i < 4; i++) await handleLogin(jsonRequest({ passcode: 'wrong' }), limiter)
    expect((await handleLogin(jsonRequest({ passcode: 'correct-horse' }), limiter)).status).toBe(200)
    for (let i = 0; i < 5; i++) {
      expect((await handleLogin(jsonRequest({ passcode: 'wrong' }), limiter)).status).toBe(401)
    }
  })

  it('limits each IP separately', async () => {
    const limiter = freshLimiter()
    for (let i = 0; i < 5; i++) await handleLogin(jsonRequest({ passcode: 'wrong' }, '203.0.113.7'), limiter)
    expect((await handleLogin(jsonRequest({ passcode: 'wrong' }, '203.0.113.7'), limiter)).status).toBe(429)
    expect((await handleLogin(jsonRequest({ passcode: 'wrong' }, '198.51.100.9'), limiter)).status).toBe(401)
  })

  it('returns 503 rather than checking the passcode when attempts cannot be recorded', async () => {
    const store = memoryLoginAttemptStore()
    store.add = async () => { throw new Error('database down') }
    const res = await handleLogin(jsonRequest({ passcode: 'correct-horse' }), freshLimiter(store))
    expect(res.status).toBe(503)
    expect(signSession).not.toHaveBeenCalled()
  })
})
