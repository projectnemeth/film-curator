import { describe, it, expect } from 'vitest'
import { POST } from '../route'

describe('POST /api/auth/logout', () => {
  it('clears the session cookie', async () => {
    const res = await POST()
    expect(res.status).toBe(200)
    const cookie = res.cookies.get('familyAuth')
    expect(cookie?.value).toBe('')
    expect(cookie?.maxAge).toBe(0)
  })

  it('clears it with the same attributes the login route sets', async () => {
    const res = await POST()
    const cookie = res.cookies.get('familyAuth')
    expect(cookie?.httpOnly).toBe(true)
    expect(cookie?.secure).toBe(true)
    expect(cookie?.sameSite).toBe('lax')
    expect(cookie?.path).toBe('/')
    const header = res.headers.get('set-cookie') ?? ''
    expect(header).toMatch(/HttpOnly/i)
    expect(header).toMatch(/Secure/i)
    expect(header).toMatch(/SameSite=lax/i)
    expect(header).toMatch(/Path=\//)
  })
})
