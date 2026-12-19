// Manual catalog refresh, 2026-12-18.
//
// Four days after the 2026-12-14 pass. Nothing new to score (0 unscored,
// non-excluded titles) and no arrivals missing from either ranking. The only
// change was two Family ratings (The Santa Clause → WATCHLISTED, That
// Christmas → NOT_INTERESTED), which made the Family cache's fingerprint
// stale. This rewrites the Family cache with the previous hand order intact,
// minus the titles no longer candidates. Adult was already fresh and is left
// alone. The exclusion queue still holds the three titles left for the
// family on 2026-12-14 (Instant Family, Spotlight, Send Help); no verdicts.
//
//   npx tsx scripts/manual-batch-2026-12-18.ts

import { prisma } from '../src/lib/prisma'
import { computeRankingFingerprint, type TasteHistoryEntry } from '../src/lib/ranking'
import { isTitleVisible } from '../src/lib/filtering'

// Same gates as src/app/api/recommendations/route.ts.
const HIDDEN_AFTER_RATING = new Set(['DISLIKED', 'LIKED', 'TOO_INAPPROPRIATE', 'NOT_INTERESTED'])
const MOVED_TO_OWN_SECTION = new Set(['LOVED', 'WATCHLISTED'])

async function writeRankingCache(mode: 'FAMILY' | 'ADULT') {
  const [titles, tasteHistory, previous] = await Promise.all([
    prisma.title.findMany({ where: { familyId: 'default' }, include: { contentScore: true } }),
    prisma.tasteRating.findMany({ where: { familyId: 'default', mode }, include: { title: true } }),
    prisma.rankingCache.findUnique({ where: { familyId_mode: { familyId: 'default', mode } } }),
  ])

  const tasteRatingByTitleId = new Map(tasteHistory.map((t) => [t.titleId, t.rating]))
  const notSeenCandidates = titles
    .filter((t) => isTitleVisible(t, mode))
    .filter((t) => {
      const rating = tasteRatingByTitleId.get(t.id) ?? ''
      return !HIDDEN_AFTER_RATING.has(rating) && !MOVED_TO_OWN_SECTION.has(rating)
    })

  const history: TasteHistoryEntry[] = tasteHistory
    .filter((t) => t.rating !== 'NOT_SEEN' && t.rating !== 'WATCHLISTED')
    .map((t) => ({
      titleName: t.title.name,
      rating: t.rating,
      director: t.title.director,
      writer: t.title.writer,
      topCast: t.title.topCast,
      studio: t.title.studio,
    }))

  const candidateIds = notSeenCandidates.map((c) => c.id)
  const candidateSet = new Set(candidateIds)
  const kept = (previous?.rankedIds ?? []).filter((id) => candidateSet.has(id))
  const keptSet = new Set(kept)
  const arrivals = candidateIds.filter((id) => !keptSet.has(id))
  const rankedIds = [...kept, ...arrivals]

  // A candidate missing from rankedIds does not sink to the bottom of the
  // dashboard — it disappears from it.
  if (rankedIds.length !== candidateIds.length || new Set(rankedIds).size !== candidateIds.length) {
    throw new Error(`${mode}: rankedIds (${rankedIds.length}) does not cover candidateIds (${candidateIds.length}) — refusing to write`)
  }

  const inputFingerprint = computeRankingFingerprint(candidateIds, history)
  await prisma.rankingCache.upsert({
    where: { familyId_mode: { familyId: 'default', mode } },
    update: { inputFingerprint, rankedIds },
    create: { familyId: 'default', mode, inputFingerprint, rankedIds },
  })
  const dropped = (previous?.rankedIds.length ?? 0) - kept.length
  console.log(`${mode}: wrote ${rankedIds.length} ranked id(s); ${dropped} dropped, ${arrivals.length} arrivals appended.`)
}

writeRankingCache('FAMILY')
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
