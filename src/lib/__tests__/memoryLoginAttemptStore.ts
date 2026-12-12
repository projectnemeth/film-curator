import type { LoginAttemptStore } from '@/lib/loginRateLimit'

/** In-memory LoginAttemptStore for tests. Every call yields to the event loop like a real database. */
export function memoryLoginAttemptStore() {
  const rows: { id: string; ipHash: string; createdAt: Date }[] = []
  let next = 0
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
  const store: LoginAttemptStore & { rows: typeof rows } = {
    rows,
    async add(ipHash, at) {
      await tick()
      const id = `row-${next++}`
      rows.push({ id, ipHash, createdAt: at })
      return id
    },
    async remove(id) {
      await tick()
      const i = rows.findIndex((r) => r.id === id)
      if (i >= 0) rows.splice(i, 1)
    },
    async countSince(since, ipHash) {
      await tick()
      return rows.filter((r) => r.createdAt >= since && (ipHash === undefined || r.ipHash === ipHash)).length
    },
    async clearIp(ipHash) {
      await tick()
      for (let i = rows.length - 1; i >= 0; i--) if (rows[i].ipHash === ipHash) rows.splice(i, 1)
    },
    async deleteBefore(before) {
      await tick()
      for (let i = rows.length - 1; i >= 0; i--) if (rows[i].createdAt < before) rows.splice(i, 1)
    },
  }
  return store
}
