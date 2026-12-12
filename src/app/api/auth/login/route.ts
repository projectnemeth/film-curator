import type { NextRequest } from 'next/server'
import { defaultLoginRateLimiter, handleLogin } from '@/lib/loginHandler'

export async function POST(req: NextRequest) {
  return handleLogin(req, defaultLoginRateLimiter)
}
