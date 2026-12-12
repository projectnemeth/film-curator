import { describe, it, expect } from 'vitest'
import { safeNextPath } from '@/lib/safeNext'

const ORIGIN = 'https://films.example.com'

describe('safeNextPath', () => {
  it.each([
    ['/rate', '/rate'],
    ['/', '/'],
    ['/settings?tab=family#top', '/settings?tab=family#top'],
  ])('follows same-origin path %s', (next, expected) => {
    expect(safeNextPath(next, ORIGIN)).toBe(expected)
  })

  it.each([
    '//evil.com',
    'https://evil.com',
    '/\\evil.com',
    'javascript:alert(1)',
    '/\t/evil.com',
    '\\\\evil.com',
    'rate',
    '',
  ])('refuses %j', (next) => {
    expect(safeNextPath(next, ORIGIN)).toBe('/')
  })

  it('refuses a missing value', () => {
    expect(safeNextPath(null, ORIGIN)).toBe('/')
    expect(safeNextPath(undefined, ORIGIN)).toBe('/')
  })
})
