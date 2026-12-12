/**
 * Returns a same-origin path to navigate to after login, or "/" when `next`
 * is missing or could leave the site. Only values that start with a single
 * "/" (not "//" or "/\") and still resolve to `origin` are followed.
 */
export function safeNextPath(next: string | null | undefined, origin: string): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/'
  try {
    const base = new URL(origin)
    const url = new URL(next, base)
    if (url.origin !== base.origin) return '/'
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return '/'
  }
}
