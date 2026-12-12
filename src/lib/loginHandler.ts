import { NextResponse, type NextRequest } from 'next/server'
import { signSession, constantTimeEqual } from '@/lib/session'
import {
  clientIp,
  createLoginRateLimiter,
  hashIp,
  prismaLoginAttemptStore,
  WINDOW_MS,
  type LoginRateLimiter,
} from '@/lib/loginRateLimit'

export const MAX_BODY_BYTES = 1024

export const defaultLoginRateLimiter = createLoginRateLimiter(prismaLoginAttemptStore)

function badRequest() {
  return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
}

/** Reads at most `limit` bytes of the body; null if it is larger. */
async function readBodyWithLimit(req: NextRequest, limit: number): Promise<string | null> {
  const declared = Number(req.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > limit) return null
  if (!req.body) return ''

  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > limit) {
      await reader.cancel().catch(() => {})
      return null
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder().decode(bytes)
}

/** The submitted passcode, or null when the body is not a small JSON object with a string passcode. */
async function readPasscode(req: NextRequest): Promise<string | null> {
  const contentType = req.headers.get('content-type') ?? ''
  if (!/^application\/json\b/i.test(contentType)) return null

  let raw: string | null
  try {
    raw = await readBodyWithLimit(req, MAX_BODY_BYTES)
  } catch {
    return null
  }
  if (raw === null) return null

  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
  const passcode = (body as { passcode?: unknown }).passcode
  return typeof passcode === 'string' ? passcode : null
}

export async function handleLogin(req: NextRequest, limiter: LoginRateLimiter) {
  const passcode = process.env.FAMILY_PASSCODE
  const secret = process.env.SESSION_SECRET
  if (!passcode || !secret) {
    return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 })
  }

  const submitted = await readPasscode(req)
  if (submitted === null) return badRequest()

  const ipHash = hashIp(secret, clientIp(req.headers))
  let ticket
  try {
    ticket = await limiter.begin(ipHash)
  } catch {
    return NextResponse.json({ error: 'Sign-in is temporarily unavailable. Please try again shortly.' }, { status: 503 })
  }
  if (!ticket.allowed) {
    return NextResponse.json(
      { error: 'Too many incorrect attempts. Please wait 15 minutes and try again.' },
      { status: 429, headers: { 'Retry-After': String(WINDOW_MS / 1000) } },
    )
  }

  if (!constantTimeEqual(submitted, passcode)) {
    return NextResponse.json({ error: 'Incorrect passcode' }, { status: 401 })
  }

  try {
    await limiter.succeeded(ipHash)
  } catch {
    // The passcode was right; a failed cleanup only means old failures age out on their own.
  }

  const sessionValue = await signSession(secret)
  const response = NextResponse.json({ ok: true })
  response.cookies.set('familyAuth', sessionValue, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    maxAge: 90 * 24 * 60 * 60,
    path: '/',
  })
  return response
}
