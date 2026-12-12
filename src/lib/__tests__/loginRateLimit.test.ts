import { describe, it, expect } from 'vitest'
import {
  clientIp,
  createLoginRateLimiter,
  hashIp,
  MAX_FAILURES_GLOBAL,
  MAX_FAILURES_PER_IP,
  RETENTION_MS,
  WINDOW_MS,
} from '@/lib/loginRateLimit'
import { memoryLoginAttemptStore } from './memoryLoginAttemptStore'

function setup(start = Date.UTC(2026, 11, 12, 18, 0, 0)) {
  const store = memoryLoginAttemptStore()
  let now = start
  const limiter = createLoginRateLimiter(store, () => now)
  return { store, limiter, advance: (ms: number) => { now += ms } }
}

describe('login rate limiter', () => {
  it('uses the agreed limits', () => {
    expect(MAX_FAILURES_PER_IP).toBe(5)
    expect(MAX_FAILURES_GLOBAL).toBe(50)
    expect(WINDOW_MS).toBe(15 * 60 * 1000)
  })

  it('allows the 5th failure from an IP and refuses the 6th', async () => {
    const { limiter } = setup()
    for (let i = 1; i <= 5; i++) {
      expect((await limiter.begin('ip-a')).allowed, `attempt ${i}`).toBe(true)
    }
    expect((await limiter.begin('ip-a')).allowed).toBe(false)
  })

  it('does not count refused attempts, so hammering does not extend the block', async () => {
    const { limiter, store } = setup()
    for (let i = 0; i < 5; i++) await limiter.begin('ip-a')
    for (let i = 0; i < 10; i++) await limiter.begin('ip-a')
    expect(store.rows.filter((r) => r.ipHash === 'ip-a')).toHaveLength(5)
  })

  it('a success clears that IP’s failures', async () => {
    const { limiter } = setup()
    for (let i = 0; i < 4; i++) await limiter.begin('ip-a')
    expect((await limiter.begin('ip-a')).allowed).toBe(true)
    await limiter.succeeded('ip-a')
    for (let i = 1; i <= 5; i++) expect((await limiter.begin('ip-a')).allowed).toBe(true)
    expect((await limiter.begin('ip-a')).allowed).toBe(false)
  })

  it('a success clears only that IP', async () => {
    const { limiter } = setup()
    for (let i = 0; i < 5; i++) await limiter.begin('ip-a')
    for (let i = 0; i < 5; i++) await limiter.begin('ip-b')
    await limiter.succeeded('ip-b')
    expect((await limiter.begin('ip-a')).allowed).toBe(false)
    expect((await limiter.begin('ip-b')).allowed).toBe(true)
  })

  it('allows attempts again once the 15-minute window has passed', async () => {
    const { limiter, advance } = setup()
    for (let i = 0; i < 5; i++) await limiter.begin('ip-a')
    expect((await limiter.begin('ip-a')).allowed).toBe(false)
    advance(WINDOW_MS + 1)
    expect((await limiter.begin('ip-a')).allowed).toBe(true)
  })

  it('refuses everyone once 50 failures happen across all IPs', async () => {
    const { limiter } = setup()
    for (let i = 0; i < 50; i++) {
      expect((await limiter.begin(`ip-${i % 25}`)).allowed).toBe(true)
    }
    expect((await limiter.begin('ip-new')).allowed).toBe(false)
  })

  it('never lets parallel attempts past the per-IP limit', async () => {
    const { limiter } = setup()
    const results = await Promise.all(Array.from({ length: 20 }, () => limiter.begin('ip-a')))
    expect(results.filter((r) => r.allowed).length).toBeLessThanOrEqual(5)
  })

  it('deletes rows older than a day', async () => {
    const { limiter, store, advance } = setup()
    await limiter.begin('ip-old')
    advance(RETENTION_MS + 1)
    await limiter.begin('ip-new')
    expect(store.rows.map((r) => r.ipHash)).toEqual(['ip-new'])
  })
})

describe('clientIp', () => {
  it('prefers x-vercel-forwarded-for', () => {
    const headers = new Headers({ 'x-vercel-forwarded-for': '203.0.113.7', 'x-forwarded-for': '198.51.100.1' })
    expect(clientIp(headers)).toBe('203.0.113.7')
  })

  it('takes the first address of a list', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '198.51.100.1, 10.0.0.1' }))).toBe('198.51.100.1')
  })

  it('falls back to "unknown"', () => {
    expect(clientIp(new Headers())).toBe('unknown')
  })
})

describe('hashIp', () => {
  it('stores SHA-256 of secret + ip, never the ip itself', () => {
    const hash = hashIp('secret', '203.0.113.7')
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash).not.toContain('203.0.113.7')
    expect(hash).toBe(hashIp('secret', '203.0.113.7'))
    expect(hash).not.toBe(hashIp('other-secret', '203.0.113.7'))
  })
})
