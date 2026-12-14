// Manual catalog refresh, 2026-12-14.
//
// Twenty-five days after the 2026-11-19 backlog pass. No taste ratings were
// given in between; 208 titles arrived. This pass:
//
//   - Reviewed the 28-title exclusion queue (25 verdicts, 3 left pending for
//     the family — see scripts/review-exclusions.ts, "Reviewed 2026-12-14").
//   - Scores every unscored, non-excluded title (107), not the newest 30:
//     the 2026-11-19 pass took the backlog to zero at the family's request,
//     and an unscored title is invisible to the sexNudity rule, so leaving
//     explicit arrivals unscored leaves them on the dashboard.
//   - Places the strongest arrivals in both rankings (hand order), then the
//     previous cache order, then remaining arrivals — the 2026-11-18 approach.
//
//   npx tsx scripts/manual-batch-2026-12-14.ts scores
//   npx tsx scripts/review-exclusions.ts --apply     # the sexNudity-6 verdicts
//   npx tsx scripts/manual-batch-2026-12-14.ts rank

import { prisma } from '../src/lib/prisma'
import { computeRankingFingerprint, type TasteHistoryEntry } from '../src/lib/ranking'
import { isTitleVisible } from '../src/lib/filtering'

// Same gates as src/app/api/recommendations/route.ts.
const HIDDEN_AFTER_RATING = new Set(['DISLIKED', 'LIKED', 'TOO_INAPPROPRIATE', 'NOT_INTERESTED'])
const MOVED_TO_OWN_SECTION = new Set(['LOVED', 'WATCHLISTED'])

type ContentRating = {
  id: string
  name: string
  violence: number
  language: number
  sexNudity: number
  scariness: number
  sourceNotes: string
}

const gk = (title: string, body: string) => `AI assessment from general knowledge (${title}): ${body}`
const low = (body: string) =>
  `AI estimate with lower confidence — a title I could not verify in detail; ${body} Treat cautiously.`

// prettier-ignore
const CONTENT_RATINGS: ContentRating[] = [
  // ---- 7+ : hidden by their scores ----
  { id: 'cmwswsjxw00lk957wfw8v6ho2', name: 'The Change-Up', violence: 1, language: 10, sexNudity: 8, scariness: 0,
    sourceNotes: gk('The Change-Up, 2011', 'body-swap sex comedy with topless nudity and several sexual encounters on screen; pervasive crude language.') },
  { id: 'cmxcwykzv00jvc2i42wn5f3eh', name: 'The Getaway', violence: 8, language: 8, sexNudity: 8, scariness: 3,
    sourceNotes: gk('The Getaway, 1994', 'heist thriller notorious for the Baldwin/Basinger sex scenes with nudity; bloody shootouts.') },
  { id: 'cmx2wv5lu00giczyryajiudz3', name: 'Bad Santa', violence: 4, language: 10, sexNudity: 7, scariness: 1,
    sourceNotes: gk('Bad Santa, 2003', 'sex in a car and a changing room, constant sexual talk; relentless profanity.') },
  { id: 'cmwswsl1b00lv957w83vi997c', name: 'Bronson', violence: 8, language: 9, sexNudity: 7, scariness: 3,
    sourceNotes: gk('Bronson, 2009', 'Tom Hardy fights naked repeatedly with extended full-frontal nudity, plus brief sexual content; brutal prison beatings.') },
  { id: 'cmxcwz32900oac2i4retf5g81', name: 'One Night Only', violence: 1, language: 8, sexNudity: 7, scariness: 0,
    sourceNotes: low('a 2026 Will Gluck sex comedy whose premise is a night when singles are allowed to have sex; scored on the premise rather than scenes I can confirm.') },

  // ---- exactly 6 : review queue ----
  { id: 'cmxmx1ivn00kh6p139li1gr9o', name: 'The English Patient', violence: 6, language: 3, sexNudity: 6, scariness: 3,
    sourceNotes: gk('The English Patient, 1996', 'the affair includes sex scenes with nudity; wartime violence including a thumb-cutting interrogation.') },
  { id: 'cmxcwz9kp00pvc2i4x1j94d0t', name: 'Lawless', violence: 9, language: 7, sexNudity: 6, scariness: 5,
    sourceNotes: gk('Lawless, 2012', 'Chastain undresses fully in a seduction scene; brutal violence including a throat-slashing and implied castration.') },
  { id: 'cmxcwz1t400nzc2i4blgtpq8q', name: 'Ted', violence: 4, language: 10, sexNudity: 6, scariness: 1,
    sourceNotes: gk('Ted, 2012', 'pervasive sexual humour, Ted with prostitutes, drug use; similar register to Superbad.') },
  { id: 'cmxcwz0mu00npc2i4r8qt0d4c', name: 'Ted 2', violence: 3, language: 10, sexNudity: 6, scariness: 1,
    sourceNotes: gk('Ted 2, 2015', 'crude sexual humour throughout (the sperm-bank sequence), drug use; same register as Ted.') },
  { id: 'cmxcwytcg00lxc2i4rdxj3azc', name: 'A Simple Favor', violence: 5, language: 8, sexNudity: 6, scariness: 3,
    sourceNotes: gk('A Simple Favor, 2018', 'several sex scenes without explicit nudity and an incest backstory; a murder plot.') },
  { id: 'cmxcwwvn1004yc2i4y1kh6nu4', name: 'Allied', violence: 5, language: 5, sexNudity: 6, scariness: 3,
    sourceNotes: gk('Allied, 2016', 'a sex scene in a car during a sandstorm and a party with sexual content; wartime shootings.') },
  { id: 'cmx2wv5ht00ghczyrwpm75mb9', name: 'Vacation', violence: 3, language: 9, sexNudity: 6, scariness: 1,
    sourceNotes: gk('Vacation, 2015', 'comic full-frontal male nudity (Hemsworth prosthetic) and constant sexual gags, including a couple attempting sex at landmarks.') },
  { id: 'cmwsws15800gb957wzbgzmlbd', name: 'Hitman', violence: 8, language: 7, sexNudity: 6, scariness: 2,
    sourceNotes: gk('Hitman, 2007', 'Kurylenko nudity in a sexualised scene; frequent gun and sword kills.') },

  // ---- Adult-register titles below 6 ----
  { id: 'cmxmx1lwu00l86p13bjgd7r6b', name: 'The Running Man', violence: 8, language: 6, sexNudity: 1, scariness: 4,
    sourceNotes: gk('The Running Man, 1987', 'cartoonish game-show kills (chainsaw, electrocution); no nudity.') },
  { id: 'cmxmx0xts00f36p13tuch7hmv', name: 'The Grey', violence: 7, language: 9, sexNudity: 0, scariness: 8,
    sourceNotes: gk('The Grey, 2012', 'wolf attacks and a gruesome plane crash; heavy profanity; relentless tension.') },
  { id: 'cmxmx0gl400ar6p1375hlt0vv', name: 'The Thin Red Line', violence: 8, language: 6, sexNudity: 3, scariness: 6,
    sourceNotes: gk('The Thin Red Line, 1998', 'Guadalcanal combat with graphic deaths; brief non-sexual nudity among islanders and tender memories of a wife.') },
  { id: 'cmxmx0g1100am6p132q33nkyx', name: 'Four Weddings and a Funeral', violence: 0, language: 7, sexNudity: 4, scariness: 0,
    sourceNotes: gk('Four Weddings and a Funeral, 1994', 'a brief, non-graphic sex scene; the famous opening run of f-words.') },
  { id: 'cmxmwzy9g00656p13ipvlkkem', name: 'Shelter', violence: 8, language: 6, sexNudity: 1, scariness: 4,
    sourceNotes: low('a 2026 Jason Statham action thriller; generic Statham-vehicle estimate.') },
  { id: 'cmxcwzfxo00rfc2i4yigp4zc0', name: "Bridget Jones's Baby", violence: 0, language: 6, sexNudity: 5, scariness: 0,
    sourceNotes: gk("Bridget Jones's Baby, 2016", 'two one-night stands played for comedy, no explicit nudity; matches the first film\'s 5.') },
  { id: 'cmxcwzapw00q5c2i4cdlkbe1g', name: 'Bridget Jones: The Edge of Reason', violence: 1, language: 6, sexNudity: 5, scariness: 0,
    sourceNotes: gk('Bridget Jones: The Edge of Reason, 2004', 'sexual references and brief comic nudity; a Thai prison stretch.') },
  { id: 'cmxcwzds400qwc2i4i7f120ok', name: 'Friday', violence: 4, language: 10, sexNudity: 4, scariness: 1,
    sourceNotes: gk('Friday, 1995', 'pervasive profanity and marijuana use; sexual references, brief sexual content.') },
  { id: 'cmxcwzdbx00qsc2i4b2pjl8xg', name: 'Triple 9', violence: 9, language: 9, sexNudity: 4, scariness: 5,
    sourceNotes: gk('Triple 9, 2016', 'cartel beheading imagery and close-range shootings; brief nudity.') },
  { id: 'cmxcwzd3t00qqc2i4c5djs2es', name: 'The Courier', violence: 8, language: 7, sexNudity: 1, scariness: 3,
    sourceNotes: low('a 2019 direct-to-streaming Kurylenko action film; generic single-location shoot-out estimate.') },
  { id: 'cmxcwzbqb00qec2i4das059ha', name: 'Playing It Cool', violence: 1, language: 7, sexNudity: 4, scariness: 0,
    sourceNotes: low('a 2014 Chris Evans romantic comedy with R-rated language and sexual references.') },
  { id: 'cmxcwz2pd00o7c2i4x0gz0918', name: "The King's Man", violence: 8, language: 5, sexNudity: 2, scariness: 4,
    sourceNotes: gk("The King's Man, 2021", 'WWI trench combat and stylised fights; Rasputin\'s scene is suggestive but not explicit.') },
  { id: 'cmxcwyolw00krc2i4qmi585g5', name: 'Mad Max', violence: 7, language: 4, sexNudity: 3, scariness: 6,
    sourceNotes: gk('Mad Max, 1979', 'biker-gang violence including the off-screen killing of wife and child; brief nudity.') },
  { id: 'cmxcwyn4k00kec2i49n5t3qec', name: 'Joy Ride', violence: 6, language: 7, sexNudity: 2, scariness: 8,
    sourceNotes: gk('Joy Ride, 2001', 'a psychopathic trucker stalks and torments three young people; a victim\'s jaw is torn off off-screen.') },
  { id: 'cmxcwymg600k8c2i4ple4wuee', name: 'Platoon', violence: 9, language: 10, sexNudity: 3, scariness: 6,
    sourceNotes: gk('Platoon, 1986', 'Vietnam combat and a village atrocity, an attempted rape stopped by the hero; drug use.') },
  { id: 'cmxcwyapv00hdc2i47me897um', name: 'Bullet Train', violence: 8, language: 9, sexNudity: 1, scariness: 3,
    sourceNotes: gk('Bullet Train, 2022', 'stylised, bloody comic violence; frequent profanity.') },
  { id: 'cmxcwy61b00g8c2i499kpvqqn', name: 'Prey', violence: 8, language: 2, sexNudity: 0, scariness: 7,
    sourceNotes: gk('Prey, 2022', 'Predator creature kills and gory trapper deaths; no sexual content.') },
  { id: 'cmxcwy48f00fsc2i4x5lbli9t', name: 'Die Hard 2', violence: 8, language: 9, sexNudity: 2, scariness: 4,
    sourceNotes: gk('Die Hard 2, 1990', 'shootings, an icicle to the eye, a plane crash; brief rear nudity on a TV.') },
  { id: 'cmxcwy2ni00fec2i4lstbfhcc', name: 'Send Help', violence: 7, language: 6, sexNudity: 1, scariness: 6,
    sourceNotes: low('a 2026 Sam Raimi survival thriller; estimate from the premise and Raimi\'s register. Exclusion still pending.') },
  { id: 'cmxcwxz1j00eic2i4plgh0mxs', name: 'Kingsman: The Secret Service', violence: 9, language: 9, sexNudity: 5, scariness: 3,
    sourceNotes: gk('Kingsman: The Secret Service, 2015', 'the church massacre and exploding heads; a crude closing sexual gag with brief rear nudity.') },
  { id: 'cmxcwxy4z00eac2i4p3198gnp', name: 'Die Hard: With a Vengeance', violence: 7, language: 10, sexNudity: 1, scariness: 4,
    sourceNotes: gk('Die Hard: With a Vengeance, 1995', 'bombings and shootouts; very frequent profanity.') },
  { id: 'cmxcwxvte00dqc2i48ayr8vaf', name: 'Kingdom of Heaven', violence: 9, language: 3, sexNudity: 3, scariness: 4,
    sourceNotes: gk('Kingdom of Heaven, 2005', 'large Crusades battles with graphic deaths; a brief love scene.') },
  { id: 'cmxcwxkuc00b2c2i4xu5ores1', name: '14TH', violence: 4, language: 4, sexNudity: 0, scariness: 2,
    sourceNotes: low('a 2026 Ava DuVernay documentary on the 14th Amendment; archival racial violence assumed.') },
  { id: 'cmxcwxjps00asc2i4rxldk485', name: 'Life', violence: 7, language: 8, sexNudity: 0, scariness: 8,
    sourceNotes: gk('Life, 2017', 'alien-creature kills aboard the ISS; strong language.') },
  { id: 'cmxcwxfig009rc2i4iy0mnz6b', name: 'The Kitchen', violence: 8, language: 9, sexNudity: 2, scariness: 3,
    sourceNotes: gk('The Kitchen, 2019', 'mob shootings and a bathtub dismemberment; frequent profanity.') },
  { id: 'cmxcwx0mp0065c2i4c51wzsmu', name: 'Secrets', violence: 6, language: 5, sexNudity: 2, scariness: 4,
    sourceNotes: low('a 2026 Indonesian thriller about a mother\'s violent past; generic estimate.') },
  { id: 'cmxcwwtx2004jc2i46u3x8myg', name: 'Flags of Our Fathers', violence: 9, language: 6, sexNudity: 0, scariness: 6,
    sourceNotes: gk('Flags of Our Fathers, 2006', 'graphic Iwo Jima combat including mutilated bodies.') },
  { id: 'cmxcwwt3m004cc2i4dlbol3l7', name: 'Beverly Hills Cop', violence: 6, language: 10, sexNudity: 4, scariness: 2,
    sourceNotes: gk('Beverly Hills Cop, 1984', 'shootouts, pervasive profanity; topless dancers in a strip-club scene.') },
  { id: 'cmxcwws1c0043c2i40qane2ay', name: 'By Any Means', violence: 8, language: 8, sexNudity: 2, scariness: 4,
    sourceNotes: low('a 2026 crime drama about civil-rights-era murders; estimate from the premise.') },
  { id: 'cmx2wvnwp00l6czyrln975t4g', name: 'Aadarsha Kutumbam House No: 47 - AK47', violence: 3, language: 3, sexNudity: 1, scariness: 1,
    sourceNotes: low('a 2026 Telugu family drama; R rating unexplained, so a generic estimate.') },
  { id: 'cmx2wvci700i9czyrxi0pz8n0', name: '7 Dogs', violence: 8, language: 5, sexNudity: 2, scariness: 3,
    sourceNotes: low('a 2026 Arabic-language action film about drug cartels; generic action estimate.') },
  { id: 'cmx2wv7ng00h1czyrnwrsq9in', name: 'The Child', violence: 2, language: 4, sexNudity: 1, scariness: 2,
    sourceNotes: low('a 2026 Spanish grief drama after a school explosion; generic drama estimate.') },
  { id: 'cmx2wv6sp00gtczyrk2ktci9n', name: 'The Hunchback, Soul of Paris', violence: 7, language: 4, sexNudity: 3, scariness: 5,
    sourceNotes: low('a 2026 French period thriller; the hunted-for-experiments premise suggests strong violence.') },
  { id: 'cmx2wv6gz00gqczyrv3e3tayb', name: 'The Mosquito Bowl', violence: 8, language: 8, sexNudity: 2, scariness: 5,
    sourceNotes: low('a 2026 Peter Berg WWII Okinawa drama; estimate from the premise and Berg\'s register.') },
  { id: 'cmx2wuhg500acczyrz13ii1c9', name: 'Sabotage', violence: 10, language: 10, sexNudity: 4, scariness: 6,
    sourceNotes: gk('Sabotage, 2014', 'team members found gutted and pinned to a ceiling, graphic gore throughout; strip-club nudity.') },
  { id: 'cmx2wu32a006oczyrcap08r8x', name: 'Violent Night 2', violence: 9, language: 8, sexNudity: 1, scariness: 4,
    sourceNotes: low('the 2026 sequel to Violent Night (scored 9/8/1/4 here); assumed the same register.') },
  { id: 'cmx2wtn6b002pczyraa77uvk1', name: 'The Expendables', violence: 9, language: 7, sexNudity: 1, scariness: 3,
    sourceNotes: gk('The Expendables, 2010', 'explosive mercenary violence with gore; a waterboarding scene.') },
  { id: 'cmx2wtkgd0020czyrb5ce0lv0', name: 'Legend of the White Dragon', violence: 7, language: 5, sexNudity: 1, scariness: 3,
    sourceNotes: low('a 2026 independent superhero action film; generic estimate.') },
  { id: 'cmxmx1qbk00mc6p13qe8emhnl', name: 'Permafrost', violence: 6, language: 7, sexNudity: 2, scariness: 3,
    sourceNotes: low('a 2026 Swedish buddy-cop action comedy; generic estimate.') },
  { id: 'cmxmx1q3r00ma6p13jrjyhi1x', name: 'Proxies', violence: 6, language: 5, sexNudity: 3, scariness: 4,
    sourceNotes: low('a 2026 Oriol Paulo twist thriller; estimate from his earlier films.') },
  { id: 'cmxmx13h800gj6p13j7bmfpvw', name: 'Juliet, Naked', violence: 0, language: 6, sexNudity: 3, scariness: 0,
    sourceNotes: gk('Juliet, Naked, 2018', 'R for language; implied sex without nudity.') },
  { id: 'cmxmx10vq00fv6p13efbl9sef', name: 'the eternal sunshine diaries: the making of the tour', violence: 0, language: 7, sexNudity: 1, scariness: 0,
    sourceNotes: low('a 2026 Ariana Grande tour documentary; rated R presumably for language.') },
  { id: 'cmwsws61c00ho957w6gzfy4u0', name: 'Alien: Romulus', violence: 8, language: 6, sexNudity: 0, scariness: 9,
    sourceNotes: gk('Alien: Romulus, 2024', 'facehugger and chestburster gore, body horror; sustained terror.') },
  { id: 'cmwswsbpd00j9957w95lec9b2', name: 'Spotlight', violence: 0, language: 6, sexNudity: 1, scariness: 1,
    sourceNotes: gk('Spotlight, 2015', 'survivors describe clergy abuse in interviews; nothing depicted. Exclusion still pending.') },
  { id: 'cmwswrjiq00bg957wt8sxsspd', name: 'Last Meal', violence: 4, language: 3, sexNudity: 3, scariness: 2,
    sourceNotes: low('a 2026 Turkish romantic drama; generic estimate.') },
  { id: 'cmwswrito00b9957wfsx3tlhx', name: 'Madden', violence: 1, language: 8, sexNudity: 1, scariness: 0,
    sourceNotes: low('a 2026 David O. Russell football biopic; R presumably for language.') },
  { id: 'cmwswqv9t004p957wtz0no5pv', name: 'The Great Flood', violence: 4, language: 3, sexNudity: 0, scariness: 5,
    sourceNotes: low('a 2025 Korean disaster sci-fi; peril rather than gore assumed.') },
  { id: 'cmwswqj37001e957wuad7zdr0', name: 'Gentle Monster', violence: 2, language: 4, sexNudity: 3, scariness: 3,
    sourceNotes: low('a 2026 Marie Kreutzer drama about a family secret, reportedly involving child-abuse material; nothing explicit assumed, but the subject is dark.') },

  // ---- PG-13 ----
  { id: 'cmxmx26rr00qi6p13t1rimt4b', name: 'Big Fish', violence: 3, language: 2, sexNudity: 3, scariness: 3,
    sourceNotes: gk('Big Fish, 2003', 'a giant and a witch, brief rear nudity at a skinny-dip; mild peril.') },
  { id: 'cmxmx1x5c00o26p1371vcrz9l', name: 'In Waves', violence: 1, language: 3, sexNudity: 2, scariness: 1,
    sourceNotes: low('a 2026 animated teen romance with a tragic turn; generic estimate.') },
  { id: 'cmxmx1pvy00m86p139lzmcvxn', name: 'Bad Day', violence: 3, language: 5, sexNudity: 1, scariness: 1,
    sourceNotes: low('a 2026 Cameron Diaz action comedy; generic PG-13 estimate.') },
  { id: 'cmxmx1pg100m46p13rddqvr3r', name: 'Red Eye', violence: 5, language: 4, sexNudity: 0, scariness: 6,
    sourceNotes: gk('Red Eye, 2005', 'an in-flight menace thriller, a throat stabbing with a pen; tension over gore.') },
  { id: 'cmxmx1pbm00m36p13tp6j0hyc', name: "Something's Gotta Give", violence: 0, language: 4, sexNudity: 4, scariness: 0,
    sourceNotes: gk("Something's Gotta Give, 2003", 'Nicholson\'s rear view and a glimpse of Keaton; a non-graphic love scene.') },
  { id: 'cmxmx1p3m00m16p13er3sxg1v', name: 'The Naked Gun 2½: The Smell of Fear', violence: 3, language: 3, sexNudity: 4, scariness: 1,
    sourceNotes: gk('The Naked Gun 2½, 1991', 'slapstick and sexual innuendo; same register as the first film (4).') },
  { id: 'cmxmx1ozl00m06p13sz4nd44h', name: 'Knight and Day', violence: 6, language: 4, sexNudity: 2, scariness: 2,
    sourceNotes: gk('Knight and Day, 2010', 'many bloodless shootouts; mild innuendo.') },
  { id: 'cmxmx1ong00lx6p13nz8fd8g2', name: 'Instant Family', violence: 1, language: 5, sexNudity: 2, scariness: 1,
    sourceNotes: gk('Instant Family, 2018', 'some language and an inappropriate-texting subplot involving a teen; no nudity. Exclusion still pending.') },
  { id: 'cmxmx1mcg00lc6p13bgtkhcja', name: 'Easy A', violence: 0, language: 5, sexNudity: 4, scariness: 0,
    sourceNotes: gk('Easy A, 2010', 'built on sexual rumours, with a faked-sex scene for comedy; no nudity.') },
  { id: 'cmxmx13tq00gm6p136kcb8j0k', name: 'Eight Crazy Nights', violence: 2, language: 4, sexNudity: 2, scariness: 1,
    sourceNotes: gk('Eight Crazy Nights, 2002', 'animated Sandler crude humour (deer, outhouse gags).') },
  { id: 'cmxmx0gt700at6p134sdsz56w', name: 'The League of Extraordinary Gentlemen', violence: 6, language: 2, sexNudity: 1, scariness: 4,
    sourceNotes: gk('The League of Extraordinary Gentlemen, 2003', 'steampunk action and a Hyde transformation; bloodless.') },
  { id: 'cmxcwzf0q00r7c2i47mwqwr57', name: "A Merry Friggin' Christmas", violence: 1, language: 5, sexNudity: 2, scariness: 0,
    sourceNotes: gk("A Merry Friggin' Christmas, 2014", 'family-dysfunction comedy with language and drinking.') },
  { id: 'cmxcwzdfz00qtc2i4pgxkphnp', name: 'The Nutty Professor', violence: 1, language: 5, sexNudity: 4, scariness: 1,
    sourceNotes: gk('The Nutty Professor, 1996', 'crude sexual humour at the Klump dinner table and from Buddy Love.') },
  { id: 'cmxcwzcr500qnc2i4cmr7d5j6', name: 'Last Holiday', violence: 0, language: 2, sexNudity: 1, scariness: 0,
    sourceNotes: gk('Last Holiday, 2006', 'gentle comedy; very mild.') },
  { id: 'cmxcwz8c500pkc2i4th5bhyzo', name: 'Lincoln', violence: 4, language: 4, sexNudity: 0, scariness: 2,
    sourceNotes: gk('Lincoln, 2012', 'an opening battle and a cart of amputated limbs; period profanity.') },
  { id: 'cmxcwz7rk00pfc2i4et90kf7j', name: 'War Horse', violence: 5, language: 1, sexNudity: 0, scariness: 4,
    sourceNotes: gk('War Horse, 2011', 'WWI combat largely bloodless, the horse in barbed wire; a firing-squad execution.') },
  { id: 'cmxcwz3ah00occ2i4ku1v25q1', name: 'Warcraft', violence: 6, language: 1, sexNudity: 1, scariness: 4,
    sourceNotes: gk('Warcraft, 2016', 'orc-human battles; Gul\'dan\'s fel magic drains life from captives.') },
  { id: 'cmxcwyqmv00l9c2i4aw3bx7p7', name: 'Darkest Hour', violence: 1, language: 2, sexNudity: 0, scariness: 1,
    sourceNotes: gk('Darkest Hour, 2017', 'brief war imagery; political drama.') },
  { id: 'cmxcwyo9l00koc2i4v8xy01zo', name: 'Stargate', violence: 5, language: 2, sexNudity: 1, scariness: 3,
    sourceNotes: gk('Stargate, 1994', 'sci-fi firefights; Ra is an alien, not a god in earnest.') },
  { id: 'cmxcwy7qi00gnc2i4rlmgdyvh', name: 'I, Robot', violence: 5, language: 4, sexNudity: 2, scariness: 3,
    sourceNotes: gk('I, Robot, 2004', 'robot battles; a brief shower scene with rear nudity.') },
  { id: 'cmxcwy6ud00gfc2i4m0svmcpk', name: 'Maze Runner: The Death Cure', violence: 6, language: 3, sexNudity: 0, scariness: 5,
    sourceNotes: gk('Maze Runner: The Death Cure, 2018', 'zombie-like Cranks and gunfights.') },
  { id: 'cmxcwy44a00frc2i4x90ts0lq', name: 'Independence Day', violence: 5, language: 4, sexNudity: 2, scariness: 4,
    sourceNotes: gk('Independence Day, 1996', 'cities destroyed, alien autopsy; a stripper character, no nudity.') },
  { id: 'cmxcwy0i100evc2i4jri0pf3g', name: 'Alita: Battle Angel', violence: 6, language: 3, sexNudity: 0, scariness: 3,
    sourceNotes: gk('Alita: Battle Angel, 2019', 'cyborg dismemberment; mostly mechanical, not blood.') },
  { id: 'cmxcwxzxp00eqc2i4bj4947jy', name: 'Taken 3', violence: 6, language: 3, sexNudity: 1, scariness: 3,
    sourceNotes: gk('Taken 3, 2014', 'shootouts and fights; a murder in the opening act.') },
  { id: 'cmxcwxxg800e4c2i4w6psjl71', name: 'Ford v Ferrari', violence: 2, language: 5, sexNudity: 0, scariness: 2,
    sourceNotes: gk('Ford v Ferrari, 2019', 'racing crashes and a fatal accident; some language.') },
  { id: 'cmxcwxw1g00dsc2i4e8e2ekfg', name: 'Predator: Badlands', violence: 5, language: 2, sexNudity: 0, scariness: 4,
    sourceNotes: gk('Predator: Badlands, 2025', 'creature combat with android dismemberment; PG-13 tamer than the franchise.') },
  { id: 'cmxcwwykk005nc2i42wmrep0e', name: 'In a Holidaze', violence: 0, language: 3, sexNudity: 2, scariness: 0,
    sourceNotes: low('a 2026 Christmas time-loop romcom; generic estimate.') },
  { id: 'cmxcwwxxf005ic2i41wv9pxwn', name: 'Hitch', violence: 1, language: 4, sexNudity: 3, scariness: 0,
    sourceNotes: gk('Hitch, 2005', 'dating-comedy innuendo; no nudity.') },
  { id: 'cmxcwwxh0005ec2i4q4p3vpol', name: "He's Just Not That Into You", violence: 0, language: 5, sexNudity: 4, scariness: 0,
    sourceNotes: gk("He's Just Not That Into You, 2009", 'an affair with a sexual encounter, no nudity; frank sexual talk.') },
  { id: 'cmxcwwx8h005cc2i410wf3luk', name: 'Mean Girls', violence: 1, language: 5, sexNudity: 3, scariness: 0,
    sourceNotes: gk('Mean Girls (2024 musical)', 'sexual references in songs; tamer than the 2004 film (4).') },
  { id: 'cmxcwwvvk0050c2i4qu9dfl3x', name: 'Zoolander', violence: 3, language: 4, sexNudity: 4, scariness: 1,
    sourceNotes: gk('Zoolander, 2001', 'an implied orgy played for laughs, no nudity; drug jokes.') },
  { id: 'cmxcwwvag004vc2i4y4hzz1to', name: 'Naked Gun 33⅓: The Final Insult', violence: 3, language: 3, sexNudity: 4, scariness: 1,
    sourceNotes: gk('Naked Gun 33⅓, 1994', 'slapstick and innuendo, same register as the series.') },
  { id: 'cmxcwwqhl003qc2i4f6maw6jk', name: 'Bridge of Spies', violence: 3, language: 2, sexNudity: 0, scariness: 2,
    sourceNotes: gk('Bridge of Spies, 2015', 'a U-2 shootdown and a Berlin Wall shooting.') },
  { id: 'cmx2wv42i00g4czyri1xe5vsk', name: "Daddy's Home", violence: 2, language: 4, sexNudity: 3, scariness: 0,
    sourceNotes: gk("Daddy's Home, 2015", 'crude humour and sperm-count jokes; no nudity.') },
  { id: 'cmx2wv3y200g3czyrdvf1yrpr', name: 'The A-Team', violence: 6, language: 4, sexNudity: 1, scariness: 2,
    sourceNotes: gk('The A-Team, 2010', 'explosive bloodless action.') },
  { id: 'cmx2wtxlf005aczyrjxnn0czw', name: 'Knowing', violence: 5, language: 3, sexNudity: 0, scariness: 7,
    sourceNotes: gk('Knowing, 2009', 'harrowing plane-crash and subway disasters; apocalyptic dread.') },
  { id: 'cmx2wtvtt004uczyrsb1amiak', name: 'The Lord of the Rings: The War of the Rohirrim', violence: 6, language: 1, sexNudity: 0, scariness: 4,
    sourceNotes: gk('The War of the Rohirrim, 2024', 'animated siege battles; little wizardry.') },
  { id: 'cmx2wtr0v003mczyrhn80abb4', name: 'RED', violence: 6, language: 4, sexNudity: 1, scariness: 2,
    sourceNotes: gk('RED, 2010', 'comic shootouts; mild.') },
  { id: 'cmx2wtnif002sczyr0liu81hd', name: 'Divergent', violence: 5, language: 2, sexNudity: 2, scariness: 4,
    sourceNotes: gk('Divergent, 2014', 'combat training, a fear simulation with an attempted assault; a kiss.') },
  { id: 'cmx2wtcpv0003czyrzgn9ap8w', name: 'Clashing Through the Snow', violence: 0, language: 4, sexNudity: 2, scariness: 0,
    sourceNotes: low('a 2026 holiday rivals-to-lovers romcom; generic estimate.') },
  { id: 'cmx2wtc9l0000czyry9mid2ca', name: 'Kalki 2898-AD', violence: 6, language: 2, sexNudity: 1, scariness: 3,
    sourceNotes: gk('Kalki 2898-AD, 2024', 'mythological sci-fi battles; mostly bloodless.') },
  { id: 'cmwswt42500r7957wwymcq029', name: 'Scrooged', violence: 4, language: 5, sexNudity: 2, scariness: 4,
    sourceNotes: gk('Scrooged, 1988', 'slapstick ghost violence and a skeletal Ghost of Christmas Future.') },
  { id: 'cmwswt35s00qy957wxh6ql4lo', name: 'Men in Black: International', violence: 5, language: 3, sexNudity: 1, scariness: 2,
    sourceNotes: gk('Men in Black: International, 2019', 'alien shootouts; mild.') },
  { id: 'cmwswt1ru00qk957wltx9fy1r', name: 'Rush Hour 3', violence: 6, language: 6, sexNudity: 4, scariness: 2,
    sourceNotes: gk('Rush Hour 3, 2007', 'martial-arts violence; showgirl innuendo like Rush Hour 2 (4).') },
  { id: 'cmwsws1qu00gh957wero71kx5', name: 'Gods of Egypt', violence: 6, language: 2, sexNudity: 2, scariness: 3,
    sourceNotes: gk('Gods of Egypt, 2016', 'battles between gods, Set\'s monsters, the underworld.') },
  { id: 'cmwswqe0l0001957w4eghj74p', name: 'Guarding Stars', violence: 2, language: 2, sexNudity: 2, scariness: 0,
    sourceNotes: low('a 2026 holiday bodyguard romcom; generic estimate.') },
]

async function writeContentScores() {
  for (const r of CONTENT_RATINGS) {
    for (const d of ['violence', 'language', 'sexNudity', 'scariness'] as const) {
      if (!Number.isInteger(r[d]) || r[d] < 0 || r[d] > 10) throw new Error(`${r.name}: ${d}=${r[d]}`)
    }
  }
  if (new Set(CONTENT_RATINGS.map((r) => r.id)).size !== CONTENT_RATINGS.length) throw new Error('duplicate id')
  let written = 0
  for (const r of CONTENT_RATINGS) {
    const existing = await prisma.contentScore.findUnique({ where: { titleId: r.id } })
    if (existing) {
      console.warn(`skipping ${r.name}: already scored`)
      continue
    }
    await prisma.contentScore.create({
      data: {
        titleId: r.id,
        violence: r.violence,
        language: r.language,
        sexNudity: r.sexNudity,
        scariness: r.scariness,
        isUnrated: false,
        isNC17: false,
        sourceNotes: r.sourceNotes,
      },
    })
    written++
  }
  console.log(`Wrote ${written} content score(s).`)
}

// ---- Ranking ----
//
// No taste ratings since 2026-11-19, so the previous order is the base and
// is not re-sorted. The strongest arrivals are slotted in at a stated
// 1-based position (the final list's rank), each with the taste match that
// earns it; every other arrival goes to the end. Mid-December, so Christmas
// titles get a nudge in Family.

// prettier-ignore
const FAMILY_PLACEMENTS: Array<[string, number, string]> = [
  ['cmxcwyzlk00ngc2i41wbpmqwy', 3, 'How to Train Your Dragon: The Hidden World — LOVED HTTYD (2025); HTTYD 1-2 already sit at #1-2'],
  ['cmx2wvs5j00m9czyrh2bdwzgn', 5, 'Home Alone — LIKED Home Alone 2; Christmas'],
  ['cmxcwyyhf00n6c2i4nxtuk5xy', 6, 'E.T. — Spielberg family adventure; LOVED Star Wars, Apollo 13'],
  ['cmxmx1kks00kw6p13c0gzvern', 7, 'TMNT: Mutant Mayhem — the Spider-Verse sketch-animation style; LOVED both Spider-Verse films and Mitchells'],
  ['cmxcwyzy600njc2i4m17kzmx4', 8, 'Arthur Christmas — Aardman Christmas comedy; LOVED Fantastic Mr. Fox'],
  ['cmx2wtumo004jczyr5v1f4954', 9, 'Paddington — warm British family comedy, Paul King; Fantastic Mr. Fox register'],
  ['cmxmx293900r36p13acgq56ub', 12, 'Sing: Holiday Dance-Off — LIKED Sing; Christmas'],
  ['cmxcwynxc00klc2i4t7u51jub', 13, 'Shaun the Sheep Movie — LIKED The Sheep Detectives; Aardman'],
  ['cmxcwxvl100doc2i4do16b1nv', 15, 'The Muppet Christmas Carol — Christmas classic'],
  ['cmx2wwc3v00rdczyrue0jt9dh', 17, 'The Santa Clause — Christmas; LIKED Home Alone 2 / Grinch register'],
  ['cmxcwzbyt00qgc2i4i9oxs5bp', 20, 'Mr. Peabody & Sherman — DreamWorks time-travel comedy; LIKED Megamind'],
  ['cmxmx1m8i00lb6p1399ntx29d', 22, 'Hugo — Scorsese family adventure; LOVED WALL·E\'s gentle wonder'],
  ['cmwswt3kc00r2957wjnplk1me', 24, 'Happy Feet — musical animation; LIKED Sing'],
  ['cmxmwzt4e004v6p132h7hrji8', 26, 'The Greatest Showman — musical; LIKED Sing, Encanto'],
  ['cmxcwz4vj00oqc2i4c51tc6fj', 28, 'Spirit: Stallion of the Cimarron — DreamWorks; LOVED The Wild Robot\'s animal-survival story'],
  ['cmwsws55i00hf957wbismn82m', 30, 'A Minecraft Movie — game adaptation; LIKED Super Mario but DISLIKED Sonic 2, so mid-list'],
]

// prettier-ignore
const ADULT_PLACEMENTS: Array<[string, number, string]> = [
  ['cmxcwxxg800e4c2i4w6psjl71', 6, 'Ford v Ferrari — true-story drama like Air (LIKED); Matt Damon (The Martian LIKED)'],
  ['cmxcwxy4z00eac2i4p3198gnp', 8, 'Die Hard: With a Vengeance — LIKED Die Hard'],
  ['cmxcwyapv00hdc2i47me897um', 10, 'Bullet Train — David Leitch action comedy; LOVED The Gray Man and Extraction'],
  ['cmxcwwqhl003qc2i4f6maw6jk', 12, 'Bridge of Spies — Spielberg Cold War drama; LIKED Oppenheimer'],
  ['cmxcwy48f00fsc2i4x5lbli9t', 14, 'Die Hard 2 — LIKED Die Hard'],
  ['cmxcwxvte00dqc2i48ayr8vaf', 15, 'Kingdom of Heaven — LIKED Troy (historical epic); DISLIKED Gladiator II, so not higher'],
  ['cmxmx1ozl00m06p13sz4nd44h', 16, 'Knight and Day — Tom Cruise (LOVED M:I); action-romance like Mr. & Mrs. Smith (LIKED)'],
  ['cmxcwwtx2004jc2i46u3x8myg', 18, 'Flags of Our Fathers — WWII; LOVED 1917, LIKED American Sniper'],
  ['cmxcwy7qi00gnc2i4rlmgdyvh', 19, 'I, Robot — sci-fi action; LIKED In Time, The Tomorrow War'],
  ['cmxcwy61b00g8c2i499kpvqqn', 20, 'Prey — creature survival; LIKED World War Z'],
  ['cmxcwy44a00frc2i4x90ts0lq', 21, 'Independence Day — LIKED The Avengers-scale ensemble spectacle'],
  ['cmxcwz2pd00o7c2i4x0gz0918', 22, 'The King\'s Man — WWI spy action; LOVED 1917, LIKED Ministry of Ungentlemanly Warfare'],
  ['cmx2wtnif002sczyr0liu81hd', 23, 'Divergent — LIKED all four Hunger Games films'],
  ['cmxcwyqmv00l9c2i4aw3bx7p7', 24, 'Darkest Hour — WWII history; LIKED Oppenheimer'],
  ['cmxmx1pg100m46p13rddqvr3r', 26, 'Red Eye — tight thriller; LIKED Collateral, Cillian Murphy (Oppenheimer)'],
  ['cmx2wtr0v003mczyrhn80abb4', 27, 'RED — retired-spy action comedy; LIKED The Other Guys'],
  ['cmxcwz8c500pkc2i4th5bhyzo', 28, 'Lincoln — Spielberg history; LIKED Oppenheimer'],
  ['cmxcwwxxf005ic2i41wv9pxwn', 29, 'Hitch — LIKED How to Lose a Guy in 10 Days'],
  ['cmxcwwt3m004cc2i4dlbol3l7', 30, 'Beverly Hills Cop — 80s action comedy; LIKED Ferris Bueller, The Other Guys'],
  ['cmxcwymg600k8c2i4ple4wuee', 32, 'Platoon — LIKED Hurt Locker, All Quiet; heavy, so not higher'],
  ['cmxcwxz1j00eic2i4plgh0mxs', 35, 'Kingsman: The Secret Service — LIKED The Gentlemen; held back by the church massacre and closing gag, given Deadpool & Wolverine was TOO_INAPPROPRIATE'],
]

async function writeRankingCache(mode: 'FAMILY' | 'ADULT', placements: Array<[string, number, string]>) {
  const [titles, tasteHistory, previous] = await Promise.all([
    prisma.title.findMany({ where: { familyId: 'default' }, include: { contentScore: true } }),
    prisma.tasteRating.findMany({ where: { familyId: 'default', mode }, include: { title: true } }),
    prisma.rankingCache.findUnique({ where: { familyId_mode: { familyId: 'default', mode } } }),
  ])

  const tasteRatingByTitleId = new Map(tasteHistory.map((t) => [t.titleId, t.rating]))
  const visible = titles.filter((t) => isTitleVisible(t, mode))
  const notSeenCandidates = visible.filter((t) => {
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
  const placed = placements.filter(([id]) => candidateSet.has(id))
  const skipped = placements.filter(([id]) => !candidateSet.has(id))
  for (const [id] of skipped) console.warn(`${mode}: placement ${id} is not a candidate — skipped`)
  const placedSet = new Set(placed.map(([id]) => id))

  // Previous order, minus anything no longer a candidate or being placed.
  const ranked = (previous?.rankedIds ?? []).filter((id) => candidateSet.has(id) && !placedSet.has(id))
  for (const [id, position] of [...placed].sort((a, b) => a[1] - b[1])) {
    ranked.splice(Math.min(position - 1, ranked.length), 0, id)
  }
  const rankedSet = new Set(ranked)
  const arrivals = candidateIds.filter((id) => !rankedSet.has(id))
  const rankedIds = [...ranked, ...arrivals]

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
  console.log(`${mode}: wrote ${rankedIds.length} ranked id(s); ${placed.length} placed by hand, ${arrivals.length} other arrivals appended.`)
}

async function main() {
  const stage = process.argv[2]
  if (stage === 'scores') await writeContentScores()
  else if (stage === 'rank') {
    await writeRankingCache('FAMILY', FAMILY_PLACEMENTS)
    await writeRankingCache('ADULT', ADULT_PLACEMENTS)
  } else throw new Error('usage: manual-batch-2026-12-14.ts <scores|rank>')
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
