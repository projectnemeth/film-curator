// Review queue for the family's standing exclusion rule (src/lib/exclusion.ts).
//
// TMDB keywords NOMINATE a title for review; they never decide. A flagged
// title with contentFlag = null is hidden from the dashboard but undecided,
// and it stays that way until a human (or Claude, acting on the family's
// stated rule) makes a call and records it here.
//
// This script deliberately REFUSES to stamp a verdict on a title it has no
// explicit decision for. An earlier version defaulted every flagged title to
// EXCLUDED, which meant running it could permanently bury a false positive —
// a future Nope or Ip Man — with nobody ever seeing the decision get made.
// Silence is not a verdict.
//
// Usage:
//   npx tsx scripts/review-exclusions.ts           # list what needs a decision
//   npx tsx scripts/review-exclusions.ts --apply   # write the verdicts below
//
// To review: run it with no args, decide each pending title against the rule
// (see "The rule" below), add it to VERDICTS with a one-line reason, re-run
// with --apply, and commit — the map is the audit trail.
//
// The rule, as the family stated it:
//   OUT — sadistic predation (torture as spectacle, serial killers preying on
//         the helpless) and occult/spiritually dark material (demonic,
//         satanic, exorcism). Fantasy magic and horror-adjacent comedy are
//         also out, by explicit choice.
//   IN  — war and combat violence, however graphic, including torture in a
//         wartime setting; crime and cartel violence between armed
//         professionals; monster/creature and dystopian-contest threat.

import { PrismaClient } from '@prisma/client'
import { findExclusionTriggers, findScoreNomination, SEX_NUDITY_AUTO_EXCLUDE, SEX_NUDITY_REVIEW } from '../src/lib/exclusion'

const prisma = new PrismaClient()

// Explicit decisions, keyed by tmdbId. Reviewed 2026-09-05.
//
// Only the KEEP decisions are listed here. The 83 titles excluded in the
// 2026-09-05 batch are recorded in the database (Title.contentFlag) and
// need no entry — re-stating them would just be noise. Add new decisions,
// either flag, as they come up.
const VERDICTS: Record<number, { flag: 'CLEAR' | 'EXCLUDED'; why: string }> = {
  520763: { flag: 'CLEAR', why: 'A Quiet Place Part II — alien-invasion survival, not sadism' },
  762441: { flag: 'CLEAR', why: 'A Quiet Place: Day One — same' },
  762504: { flag: 'CLEAR', why: 'Nope — Jordan Peele, same register as the well-liked Get Out' },
  639933: { flag: 'CLEAR', why: 'The Northman — Viking revenge epic; combat violence, which is fine' },
  695721: { flag: 'CLEAR', why: 'The Hunger Games: Songbirds & Snakes — dystopian contest, not a torture film' },
  10483: { flag: 'CLEAR', why: 'Death Race — vehicular action; `death game` overstates it' },
  14756: { flag: 'CLEAR', why: 'Ip Man — martial-arts biopic in occupied China; wartime, not sadism' },

  // LGBTQ watchlist, reviewed 2026-09-05. The family's call: exclude films
  // the theme is actually ABOUT, keep films where a tag reflects only a
  // supporting character or a single plot beat.
  17903: { flag: 'EXCLUDED', why: 'A Frozen Flower — the relationship is the plot' },
  937287: { flag: 'EXCLUDED', why: 'Challengers — the trio dynamic is the film' },
  1397485: { flag: 'EXCLUDED', why: 'Girls Like Girls — central romance' },
  1468683: { flag: 'EXCLUDED', why: 'Heartstopper Forever — central romance' },
  1418582: { flag: 'EXCLUDED', why: 'Here the Whole Time — central romance; named by the family' },
  631842: { flag: 'EXCLUDED', why: 'Knock at the Cabin — the couple are the protagonists' },
  930094: { flag: 'EXCLUDED', why: 'Red, White & Royal Blue — central romance' },
  930564: { flag: 'EXCLUDED', why: 'Saltburn — the obsession driving the plot' },
  290098: { flag: 'EXCLUDED', why: 'The Handmaiden — central romance' },
  // Borderline: carries a single `gay marriage` tag, so it may well be
  // incidental. Excluded to match the batch; easy to flip.
  993708: { flag: 'EXCLUDED', why: 'The Threesome — single tag, treated as central pending a closer look' },
  // Excluded on the earlier fantasy-magic decision, not on this watchlist.
  338953: { flag: 'EXCLUDED', why: 'Fantastic Beasts: Secrets of Dumbledore — fantasy magic cluster' },

  // Reversal, 2026-09-05. Flagged on `demon` and excluded with the
  // fantasy-magic cluster, but the family had already rated it LOVED in
  // Family mode — so the rule was hiding a film they'd watched and liked.
  // Their own rating outranks the keyword. It's an animated K-pop musical
  // whose demons are the villains being fought, not the subject matter
  // the rule is aimed at.
  803796: { flag: 'CLEAR', why: 'KPop Demon Hunters — rated LOVED by the family; demons are the antagonists in an animated musical' },

  // The other half of the wizarding series, 2026-09-06. Only four of the
  // eight Harry Potter films carry a `black magic` tag on TMDB, so only
  // those four were ever nominated. These four were held out of the
  // dashboard by the family's own NOT_INTERESTED / TOO_INAPPROPRIATE
  // ratings instead — the right outcome by the wrong mechanism, and one
  // that would silently reverse if a rating were ever cleared.
  671: { flag: 'EXCLUDED', why: "Harry Potter and the Philosopher's Stone — wizarding series; untagged on TMDB, so never nominated" },
  767: { flag: 'EXCLUDED', why: 'Harry Potter and the Half-Blood Prince — same' },
  12444: { flag: 'EXCLUDED', why: 'Harry Potter and the Deathly Hallows: Part 1 — same' },
  12445: { flag: 'EXCLUDED', why: 'Harry Potter and the Deathly Hallows: Part 2 — same' },

  // Consistency fix, 2026-09-06. Not keyword-flagged and never
  // nominated for review: TMDB simply never tagged this one `black
  // magic`, unlike Crimes of Grindelwald. It survived on a gap in
  // crowd-sourced data rather than on any decision, while the rest of
  // the wizarding series — four Harry Potter films and both Fantastic
  // Beasts sequels — is excluded. Excluded on the family's instruction
  // so the fantasy-magic rule is coherent across the series.
  259316: { flag: 'EXCLUDED', why: 'Fantastic Beasts and Where to Find Them — same wizarding series as the excluded sequels; only survived an untagged keyword' },

  // Ranks 51-75 scoring batch, 2026-09-06.
  1595852: { flag: 'EXCLUDED', why: 'Boulevard (2026) — one depicted sex scene, and between teenage characters; the family filters sex scenes' },

  // Sexual-content review of the top-50 scoring batch, 2026-09-06.
  // All three scored exactly 6, and they split on what the nudity is
  // doing rather than how much of it there is.
  455236: { flag: 'EXCLUDED', why: 'Accident Man — brief but real sex scenes, plus non-stop sadistic gore (violence 9, language 9)' },
  8469: { flag: 'EXCLUDED', why: 'Animal House — the nudity is voyeuristic and leering, not incidental; also crude statutory-age and unconscious-woman gags' },
  1084577: { flag: 'CLEAR', why: 'Balls Up — comedic rear nudity and prop gags with no sex scenes depicted; the carve-out case exactly' },

  // Sexual-content review, 2026-09-06. The family's line: filter out sex
  // scenes, not non-sexual nudity. A score of 6 cannot tell those apart,
  // so each of these was judged on what the nudity is doing in the film.
  424: { flag: 'CLEAR', why: "Schindler's List — the nudity is the camps, not a love scene; exactly the case the rule must not catch" },
  974635: { flag: 'EXCLUDED', why: 'Hit Man — substantial actual sex scenes; this is what the rule is for (was my own #17 Adult pick)' },
  241251: { flag: 'EXCLUDED', why: 'The Boy Next Door — erotic thriller built on an affair with a teenager' },
  73586: { flag: 'EXCLUDED', why: 'Yellowstone — recurring sex scenes (TV, so hidden by the movies-only rule regardless)' },
  4239: { flag: 'CLEAR', why: 'Married... with Children — sitcom innuendo, no explicit scenes (TV, hidden regardless)' },
  2691: { flag: 'CLEAR', why: 'Two and a Half Men — same: innuendo rather than depiction (TV, hidden regardless)' },

  // Not keyword-flagged — excluded on the family's direct instruction
  // after seeing its content score. An explicit EXCLUDED verdict hides a
  // title regardless of whether any watchlist nominated it.
  8055: { flag: 'EXCLUDED', why: 'The Reader — sexNudity 8, the highest in the catalog; family asked for it gone' },

  787723: { flag: 'CLEAR', why: '13 Minutes — tornado disaster drama; subplot only' },
  937278: { flag: 'CLEAR', why: 'A Man Called Otto — supporting character; film is about an elderly widower' },
  915935: { flag: 'CLEAR', why: 'Anatomy of a Fall — courtroom drama; one element of the case' },
  974573: { flag: 'CLEAR', why: 'Another Simple Favor — subplot in a comedy thriller' },
  58841: { flag: 'CLEAR', why: 'Chicago P.D. — incidental (TV; hidden by the movies-only rule regardless)' },
  9603: { flag: 'CLEAR', why: 'Clueless — single reveal about a side character' },
  524434: { flag: 'CLEAR', why: 'Eternals — one supporting character in an ensemble' },
  661374: { flag: 'CLEAR', why: 'Glass Onion — a plot detail about one suspect' },
  490132: { flag: 'CLEAR', why: 'Green Book — road-trip drama about race; one scene' },
  84958: { flag: 'CLEAR', why: 'Loki — incidental (TV; hidden by the movies-only rule regardless)' },
  582014: { flag: 'CLEAR', why: 'Promising Young Woman — the `transgender` tag looks simply wrong' },
  18165: { flag: 'CLEAR', why: 'The Vampire Diaries — incidental (TV; hidden regardless)' },

  // ---- Reviewed 2026-09-11 (40 pending). ----

  // Kept. Creature/disaster threat and false positives, per the rule's IN
  // side: graphic is not the same as sadistic, and a keyword is evidence.
  405774: { flag: 'CLEAR', why: 'Bird Box — unseen-entity survival, same register as the cleared A Quiet Place films' },
  4638: { flag: 'CLEAR', why: 'Hot Fuzz — action-comedy about a village conspiracy; `serial killer` is a Dark Knight-style false positive' },
  643532: { flag: 'CLEAR', why: 'The Card Counter — sombre drama about a veteran interrogator; wartime torture, which the rule keeps' },
  80278: { flag: 'CLEAR', why: 'The Impossible — 2004 tsunami family-survival drama; `survival horror` is simply the wrong tag' },
  745: { flag: 'CLEAR', why: 'The Sixth Sense — melancholy ghost drama with no demonic/satanic content. Confirmed by the family 2026-09-11: they have seen it and liked it, so this one is settled rather than borderline' },
  1091: { flag: 'CLEAR', why: 'The Thing (1982) — creature paranoia among armed adults; gore is graphic, not predatory' },
  60935: { flag: 'CLEAR', why: 'The Thing (2011) — same' },
  1022796: { flag: 'CLEAR', why: 'Wish — Disney fairy-tale magic, the same register as the liked Frozen/Encanto/Tangled, not wizardry' },

  // Out — sadistic predation: violence against people who cannot fight back.
  1598: { flag: 'EXCLUDED', why: 'Cape Fear — a sexual predator terrorising a family, including their teenage daughter' },
  796: { flag: 'EXCLUDED', why: 'Cruel Intentions — sexual manipulation as cruelty, and the sex is the engine of the plot' },
  8271: { flag: 'EXCLUDED', why: 'Disturbia — the neighbour is a serial killer preying on women' },
  13510: { flag: 'EXCLUDED', why: 'Eden Lake — teens torturing a trapped couple; sadism is the film' },
  424139: { flag: 'EXCLUDED', why: 'Halloween (2018) — Michael Myers slasher' },
  11281: { flag: 'EXCLUDED', why: 'Halloween II (1981) — same' },
  610253: { flag: 'EXCLUDED', why: 'Halloween Kills (2021) — same' },
  440021: { flag: 'EXCLUDED', why: 'Happy Death Day — slasher played for comedy; horror-adjacent comedy is out by the Zombieland precedent' },
  747: { flag: 'EXCLUDED', why: 'Shaun of the Dead — zombie comedy; same precedent' },
  381288: { flag: 'EXCLUDED', why: 'Split — abducts and holds three teenage girls captive' },
  539: { flag: 'EXCLUDED', why: 'Psycho — serial killer preying on a lone woman' },
  9481: { flag: 'EXCLUDED', why: 'The Bone Collector — serial killer whose elaborate torture is the spectacle' },
  1032823: { flag: 'EXCLUDED', why: 'Trap — serial-killer protagonist who keeps a victim captive' },
  9902: { flag: 'EXCLUDED', why: 'Wrong Turn — cannibals torturing hikers' },

  // Out — the Purge series. Its premise is armed gangs hunting defenceless
  // people for a night, which is predation rather than the contest-between-
  // combatants framing that kept the Hunger Games films in.
  158015: { flag: 'EXCLUDED', why: 'The Purge — home-invasion torment of the defenceless' },
  238636: { flag: 'EXCLUDED', why: 'The Purge: Anarchy — same' },
  316727: { flag: 'EXCLUDED', why: 'The Purge: Election Year — same' },
  442249: { flag: 'EXCLUDED', why: 'The First Purge — same' },
  602223: { flag: 'EXCLUDED', why: 'The Forever Purge — same' },

  // Out — occult and spiritually dark material.
  7340: { flag: 'EXCLUDED', why: 'Carrie — religious-fanatic horror ending in a supernatural massacre' },
  16871: { flag: 'EXCLUDED', why: 'Drag Me to Hell — a demonic curse dragging a soul to hell' },
  1250: { flag: 'EXCLUDED', why: 'Ghost Rider — an explicit pact with the devil' },
  270303: { flag: 'EXCLUDED', why: 'It Follows — a sexually transmitted supernatural entity' },
  567609: { flag: 'EXCLUDED', why: 'Ready or Not — a satanic-pact cult hunting a bride' },
  82507: { flag: 'EXCLUDED', why: 'Sinister — an occult deity and filmed child murders' },
  283445: { flag: 'EXCLUDED', why: 'Sinister 2 — same' },
  437342: { flag: 'EXCLUDED', why: 'The First Omen — satanic conspiracy to birth the antichrist' },
  9913: { flag: 'EXCLUDED', why: 'The Skeleton Key — hoodoo ritual and body-swapping' },
  16307: { flag: 'EXCLUDED', why: 'The Wicker Man (1973) — pagan cult human sacrifice' },

  // Out — LGBTQ watchlist, judged the same way as the 2026-09-05 batch:
  // central to the film, not a single beat.
  341013: { flag: 'EXCLUDED', why: 'Atomic Blonde — a substantial, explicitly depicted same-sex romance strand, not an incidental beat' },
  974950: { flag: 'EXCLUDED', why: "Emilia Pérez — the protagonist's transition is the film's subject" },
  1333141: { flag: 'EXCLUDED', why: 'Lesbian Space Princess — central, and named in the title' },

  // Nominated by their own sexNudity score of 6, written in the same
  // 2026-09-11 batch. The 6 tier exists because a number cannot tell
  // non-sexual nudity from a sex scene — in both of these it is a sex
  // scene, so they go the way of Hit Man rather than Schindler's List.
  799766: { flag: 'EXCLUDED', why: 'Better Man — drug-fuelled sex including a group scene' },
  55721: { flag: 'EXCLUDED', why: 'Bridesmaids — opens on an explicit sex scene and keeps that register' },

  // Nominated by their sexNudity scores, written 2026-09-11 in the third
  // batch of the day. All three were hand-ranked into the Adult list
  // earlier the same day, before they had scores — which is exactly the
  // case this review tier exists to catch.
  2118: { flag: 'EXCLUDED', why: 'L.A. Confidential — a call-girl ring is central to the plot, with actual sex scenes; the Hit Man precedent rather than the Schindler\u2019s List one' },
  346685: { flag: 'EXCLUDED', why: 'The Girl on the Train — several explicit sex scenes, infidelity as the engine of the plot' },
  // Not excluded for sex as such: the sexual content here is a depicted
  // rape, shown at length. That is the PREDATION side of the rule — the
  // helpless preyed upon — not the sex-scene line. Sicario stays in as
  // violence between armed professionals; this is the opposite of that,
  // notwithstanding the same writer.
  395834: { flag: 'EXCLUDED', why: 'Wind River — the central crime is a rape, depicted in an extended flashback' },

  // Consistency fix, 2026-09-11, on the 2026-09-06 pattern: Ghostbusters
  // (1984) was excluded as horror-adjacent comedy, but the 2016 reboot
  // carries no `paranormal`-family keyword on TMDB, so it was never
  // nominated and sat visible. Same film, same verdict.
  43074: { flag: 'EXCLUDED', why: 'Ghostbusters (2016) — the 1984 original is excluded as horror-adjacent comedy; this was never keyword-flagged' },

  // Score nominations from the fourth batch, 2026-09-11. The two land on
  // opposite sides of the same 6.
  563: { flag: 'CLEAR', why: 'Starship Troopers — the co-ed shower scene is matter-of-fact rather than sexual, the Schindler\u2019s List side of the 6. Its bug-war gore is extreme but creature violence is explicitly kept' },
  319: { flag: 'EXCLUDED', why: 'True Romance — explicit sex, and a vicious extended beating of the heroine; the family already rated Pulp Fiction TOO_INAPPROPRIATE' },

  // Keyword nominations from the 2026-09-15 refresh.
  //
  // The occult cluster — the least ambiguous half of this batch. All four
  // are about the supernaturally dark thing the rule names, not merely
  // adjacent to it.
  622: { flag: 'EXCLUDED', why: 'The Ninth Gate — a literal hunt for a book that summons the devil; satanism is the plot' },
  1977: { flag: 'EXCLUDED', why: 'The Grudge 3 — vengeful-spirit possession horror' },
  9387: { flag: 'EXCLUDED', why: 'Conan the Barbarian (1982) — Thulsa Doom\u2019s snake cult, sorcery and ritual sacrifice; the fantasy-magic line that excluded the wizarding series' },
  635910: { flag: 'EXCLUDED', why: 'The Last Voyage of the Demeter — Dracula picking off a trapped crew. Creature threat is normally kept (A Quiet Place), but a vampire is the spiritually-dark register the family ruled out, and they already rated the Insidious films TOO_INAPPROPRIATE' },

  // Predation on the helpless, which is the other half of the rule. None
  // of these is combat or crime violence between armed professionals.
  10375: { flag: 'EXCLUDED', why: 'D-Tox — a serial killer picking off snowbound cops one by one; the stalking-the-trapped register the rule names' },
  2252: { flag: 'EXCLUDED', why: 'Eastern Promises — mob-crime framing, but the case at its centre is the rape of a trafficked 14-year-old, on the Wind River precedent rather than the Sicario one' },
  698508: { flag: 'EXCLUDED', why: 'Redeeming Love — faith-market adaptation, but its subject is the child sex-trafficking and prostitution of its heroine, with sex scenes; the predation line does not bend for the framing' },

  // Kept. The keyword is evidence, not a verdict.
  112205: { flag: 'CLEAR', why: 'The Family (2013) — Besson mob black comedy; `sadistic` overstates comic mobster brutality, the Dark Knight case. The family like the register (The Gentlemen, War Dogs)' },
  547016: { flag: 'CLEAR', why: 'The Old Guard — Joe and Nicky are supporting characters in an immortal-mercenary action film; the family\u2019s own rule keeps a tag that is not what the film is about' },
  846422: { flag: 'CLEAR', why: 'The Old Guard 2 — same pairing, same supporting status' },

  // Score nomination raised by this same run's scoring batch, 2026-09-15.
  // The 6 here is a full sex scene, intercut with the Olympic massacre.
  // The war and assassination violence would all have been kept; it is the
  // sex that decides it, on the Hit Man and L.A. Confidential precedent
  // rather than the Schindler's List one.
  612: { flag: 'EXCLUDED', why: 'Munich — an extended sex scene intercut with the massacre; the sexNudity 6 is sexual rather than incidental' },

  // Blue Moon was held pending on 2026-09-15 because whether Hart\u2019s
  // sexuality is what the film is ABOUT is the judgement the family
  // reserved for themselves. They ruled the same day: exclude. Recorded
  // here so the call is not re-litigated at the next refresh.
  1299655: { flag: 'EXCLUDED', why: 'Blue Moon — family decision; Hart\u2019s closeted homosexuality reads as central enough to the portrait to fall under the LGBTQ watchlist rule' },

  // ---- Reviewed 2026-10-17 (68 pending). ----
  //
  // The bulk of this queue is the slasher/occult horror backlog, which
  // the rule decides on sight. The calls worth reading are the thirteen
  // CLEARs below: Bond torture beats, creature/zombie threat, and LGBTQ
  // tags that attach to a supporting character rather than the subject.

  // Kept — the keyword is evidence, not a verdict.
  //
  // CALIBRATION, 2026-10-17: five of the thirteen CLEARs below were
  // reversed by the family the same day (The Equalizer, and the four
  // LGBTQ-tag calls). Two lessons for the next refresh, both of which say
  // my threshold was set too low:
  //   - On the LGBTQ watchlist, "only a supporting character" is not the
  //     bar the family applies. A named character with a storyline counts
  //     as central enough. Reserve CLEAR for a single line or a one-scene
  //     reveal — Green Book and Clueless, not Perks or Ma Rainey.
  //   - "Crime violence between armed professionals" does not save a film
  //     whose kills are staged as spectacle. The Equalizer's content score
  //     (violence 9) was the better guide than the genre.
  // When in doubt on either watchlist, exclude or leave pending.
  36557: { flag: 'CLEAR', why: 'Casino Royale — the torture scene is one beat in a spy thriller, not the film' },
  36669: { flag: 'CLEAR', why: 'Die Another Day — same: a Bond title-sequence beat' },
  7191: { flag: 'CLEAR', why: 'Cloverfield — monster/creature threat, explicitly in-bounds' },
  396535: { flag: 'CLEAR', why: 'Train to Busan — zombie survival; the family LIKED World War Z' },
  1083862: { flag: 'CLEAR', why: 'Resident Evil: Death Island — creature threat, same basis as Train to Busan' },
  906126: { flag: 'CLEAR', why: 'Society of the Snow — Andes-crash survival; the cannibalism is endurance, not predation' },
  156022: { flag: 'EXCLUDED', why: 'The Equalizer — family decision, reversing my 2026-10-17 CLEAR; the corkscrew/nail-gun kills are torture as spectacle even though the victims are armed criminals' },
  97630: { flag: 'CLEAR', why: 'Zero Dark Thirty — named in src/lib/exclusion.ts as a film that stays in the pool' },
  466272: { flag: 'CLEAR', why: 'Once Upon a Time... in Hollywood — the `satanic cult` tag is the Manson family; the film is a Hollywood hangout picture, not occult material' },
  84892: { flag: 'EXCLUDED', why: 'The Perks of Being a Wallflower — family decision, reversing my 2026-10-17 CLEAR' },
  615667: { flag: 'EXCLUDED', why: "Ma Rainey's Black Bottom — family decision, reversing my 2026-10-17 CLEAR" },
  718032: { flag: 'EXCLUDED', why: 'Licorice Pizza — family decision, reversing my 2026-10-17 CLEAR' },
  567690: { flag: 'EXCLUDED', why: 'Dear Evan Hansen — family decision, reversing my 2026-10-17 CLEAR' },

  // Excluded — LGBTQ watchlist, subject rather than supporting character.
  398818: { flag: 'EXCLUDED', why: 'Call Me by Your Name — central romance' },
  376867: { flag: 'EXCLUDED', why: 'Moonlight — central to the portrait' },
  541305: { flag: 'EXCLUDED', why: 'Kajillionaire — the romance carries the ending, more than a single beat' },
  1541560: { flag: 'EXCLUDED', why: 'Stop! That! Train! — drag-queen comedy; the subject' },

  // Excluded — occult, demonic and satanic material.
  184345: { flag: 'EXCLUDED', why: 'A Haunted House 2 — demonic possession played for laughs; horror-adjacent comedy is out' },
  1224993: { flag: 'EXCLUDED', why: 'Dark Nuns — exorcism' },
  47327: { flag: 'EXCLUDED', why: 'Drive Angry — satanic cult, escape from hell' },
  109428: { flag: 'EXCLUDED', why: 'Evil Dead (2013) — demonic possession' },
  493922: { flag: 'EXCLUDED', why: 'Hereditary — demonic cult; the subject' },
  530385: { flag: 'EXCLUDED', why: 'Midsommar — pagan cult and human sacrifice' },
  38358: { flag: 'EXCLUDED', why: 'The Last Exorcism — exorcism' },
  758323: { flag: 'EXCLUDED', why: "The Pope's Exorcist — exorcism" },
  794: { flag: 'EXCLUDED', why: 'The Omen — the antichrist' },
  23827: { flag: 'EXCLUDED', why: 'Paranormal Activity — demonic haunting' },
  565: { flag: 'EXCLUDED', why: 'The Ring — supernatural curse horror' },
  2655: { flag: 'EXCLUDED', why: 'What Lies Beneath — seance and vengeful-ghost thriller' },
  1072342: { flag: 'EXCLUDED', why: 'Night Swim — supernatural horror' },
  532408: { flag: 'EXCLUDED', why: 'The Boogeyman — a creature preying on a grieving family' },
  8413: { flag: 'EXCLUDED', why: 'Event Horizon — hell-dimension horror with sustained gore' },
  812225: { flag: 'EXCLUDED', why: 'Black Clover: Sword of the Wizard King — fantasy magic cluster' },
  1311031: { flag: 'EXCLUDED', why: 'Demon Slayer: Infinity Castle — demons are the subject' },
  1322562: { flag: 'EXCLUDED', why: 'Mononoke the Movie III — occult spirits are the subject' },
  576845: { flag: 'EXCLUDED', why: 'Last Night in Soho — ghost-haunting psychological horror' },

  // Excluded — sadistic predation: slashers, serial killers, torture.
  176: { flag: 'EXCLUDED', why: 'Saw — torture as the premise' },
  1690: { flag: 'EXCLUDED', why: 'Hostel — torture porn' },
  2662: { flag: 'EXCLUDED', why: 'House of 1000 Corpses — sadistic horror' },
  18405: { flag: 'EXCLUDED', why: 'The Last House on the Left — rape and revenge torture' },
  9792: { flag: 'EXCLUDED', why: 'The Hills Have Eyes — predation on a stranded family' },
  274: { flag: 'EXCLUDED', why: 'The Silence of the Lambs — named in src/lib/exclusion.ts as the canonical exclusion' },
  10665: { flag: 'EXCLUDED', why: 'The Strangers — home-invasion terror of the helpless' },
  509635: { flag: 'EXCLUDED', why: 'Alone — abduction and pursuit of a lone woman' },
  502416: { flag: 'EXCLUDED', why: 'Ma — predation on teenagers' },
  276488: { flag: 'EXCLUDED', why: 'Let Us Prey — serial killer' },
  532671: { flag: 'EXCLUDED', why: 'The Prodigy — a murderous child' },
  531309: { flag: 'EXCLUDED', why: 'Brightburn — a child killing the helpless' },
  7980: { flag: 'EXCLUDED', why: 'The Lovely Bones — a serial killer preying on a child' },
  9966: { flag: 'EXCLUDED', why: 'The Messengers — child murder' },
  588: { flag: 'EXCLUDED', why: 'Silent Hill — occult plus sustained mutilation' },
  311: { flag: 'EXCLUDED', why: 'Once Upon a Time in America — extended rape scenes' },
  9495: { flag: 'EXCLUDED', why: 'The Crow — built on a sadistic rape-and-murder backstory' },
  4488: { flag: 'EXCLUDED', why: 'Friday the 13th — slasher' },
  9725: { flag: 'EXCLUDED', why: 'Friday the 13th Part 2 — slasher' },
  9728: { flag: 'EXCLUDED', why: 'Friday the 13th Part III — slasher' },
  2082: { flag: 'EXCLUDED', why: 'Halloween (2007) — slasher' },
  24150: { flag: 'EXCLUDED', why: 'Halloween II (2009) — slasher' },
  616820: { flag: 'EXCLUDED', why: 'Halloween Ends — slasher' },
  4234: { flag: 'EXCLUDED', why: 'Scream 3 — slasher' },
  4247: { flag: 'EXCLUDED', why: 'Scary Movie — slasher parody; horror-adjacent comedy is out on the Zombieland precedent' },
  10585: { flag: 'EXCLUDED', why: "Child's Play (1988) — slasher" },
  11187: { flag: 'EXCLUDED', why: "Child's Play 3 — slasher" },
  533642: { flag: 'EXCLUDED', why: "Child's Play (2019) — slasher" },
  11932: { flag: 'EXCLUDED', why: 'Bride of Chucky — slasher' },
  11249: { flag: 'EXCLUDED', why: 'Seed of Chucky — slasher' },
  760104: { flag: 'EXCLUDED', why: 'X — slasher' },
  1023922: { flag: 'EXCLUDED', why: 'MaXXXine — slasher' },

  // Decided in the same pass as its content score, so it never sits
  // pending: scored sexNudity 6, and the nudity here is the Mayfair
  // brothel/blackmail-photo material rather than anything incidental.
  // The Hit Man precedent, not the Schindler's List one.
  8848: { flag: 'EXCLUDED', why: 'The Bank Job — real sex scenes and sustained sexual nudity alongside the heist plot' },

  // ---- Second pass, 2026-10-17: the sexNudity-6 nominations thrown up by
  // the 100-title scoring batch. Three were decided straight away; the
  // other three were put to the family, on the Blue Moon precedent that
  // this particular judgement is theirs, and they ruled the same day —
  // keep Blade Runner 2049, exclude the other two.
  187017: { flag: 'EXCLUDED', why: '22 Jump Street — a depicted sex scene on top of wall-to-wall crude sexual humour' },
  820525: { flag: 'EXCLUDED', why: 'After Everything — built on depicted sex, like the rest of the After series (After We Fell already scored 7 and auto-excluded)' },
  524: { flag: 'EXCLUDED', why: 'Casino — real sex and nudity, and the vise and bat killings are torture as spectacle; it fails both halves of the rule' },

  // Family decisions, 2026-10-17. Recorded so they are not re-litigated at
  // the next refresh.
  335984: { flag: 'CLEAR', why: 'Blade Runner 2049 — family decision; the nudity is atmosphere and the Joi/Mariette scene is not what the rule is aimed at' },
  508: { flag: 'EXCLUDED', why: 'Love Actually — family decision; the body-double subplot simulates sex throughout, comic framing notwithstanding' },
  1032863: { flag: 'EXCLUDED', why: 'The Love Hypothesis — family decision; excluded rather than left hidden on an unverified score' },

  // ---- Reviewed 2026-11-07 (19 pending). ----
  //
  // Judged on the stricter 2026-10-17 calibration above: a named character
  // with a storyline is enough on the LGBTQ watchlist, and when in doubt,
  // exclude or leave pending. Two titles stay pending (Brotherhood of the
  // Wolf, Dhurandhar: The Revenge) because I could not judge them honestly.

  // Excluded — sadistic predation.
  167032: { flag: 'EXCLUDED', why: "Curse of Chucky — slasher; same as the rest of the Child's Play series" },
  11033: { flag: 'EXCLUDED', why: 'Dressed to Kill — De Palma slasher, a razor killer stalking women' },
  457799: { flag: 'EXCLUDED', why: 'Extremely Wicked, Shockingly Evil and Vile — the Ted Bundy story' },
  949423: { flag: 'EXCLUDED', why: 'Pearl — slasher; prequel to X, which is already excluded' },
  1159559: { flag: 'EXCLUDED', why: 'Scream 7 — slasher' },
  281: { flag: 'EXCLUDED', why: 'Strange Days — the POV rape-murder playback is the sadistic centrepiece' },
  505058: { flag: 'EXCLUDED', why: 'Unfriended: Dark Web — captives tortured and killed for a dark-web audience; the lesbian couple are also central' },

  // Excluded — occult, demonic and satanic material.
  9003: { flag: 'EXCLUDED', why: 'Hellraiser — demonic Cenobites, mutilation; fails both halves of the rule' },
  591275: { flag: 'EXCLUDED', why: 'Fear Street: 1666 — witchcraft and a pact with the devil' },
  986097: { flag: 'EXCLUDED', why: 'HIM — satanic sports horror' },
  287903: { flag: 'EXCLUDED', why: 'Krampus — demon horror-comedy; horror-adjacent comedy is out on the Zombieland precedent' },
  957452: { flag: 'EXCLUDED', why: 'The Crow (2024) — resurrection through an underworld pact with a soul-trading villain, plus gore; the 1994 film is already excluded' },

  // Excluded — LGBTQ watchlist, central or a named storyline.
  957304: { flag: 'EXCLUDED', why: 'Drive-Away Dolls — lesbian road comedy; the subject' },
  961323: { flag: 'EXCLUDED', why: "Nimona — Ballister and Ambrosius's relationship drives the plot; confirmed as a family decision 2026-11-07" },
  455: { flag: 'EXCLUDED', why: "Bend It Like Beckham — Tony's coming-out is a named storyline, plus the running mistaken-lesbian subplot; the 2026-10-17 calibration says that is enough; confirmed as a family decision 2026-11-07" },
  1182047: { flag: 'EXCLUDED', why: "The Apprentice — a depicted rape, and Roy Cohn's sexuality is part of the portrait" },
  // Not keyword-nominated; caught while ranking Family mode.
  877269: { flag: 'EXCLUDED', why: "Strange World — Ethan's crush on Diazo is a named, recurring storyline; not keyword-nominated, but confirmed as a family decision 2026-11-07" },

  // Kept.
  267935: { flag: 'CLEAR', why: "The BFG — the `cannibal` tag is Dahl's child-eating giants, a fairy-tale creature threat; not predation as the rule means it; confirmed as a family decision 2026-11-07" },

  // Decided in the same pass as their content scores (scripts/manual-batch-2026-11-07.ts).
  // These are the sexNudity-6 nominations, judged on what the nudity is doing.
  814: { flag: 'EXCLUDED', why: 'An American Werewolf in London — depicted sex scene and nude scenes, and it is horror-comedy, out on the Zombieland precedent' },
  11644: { flag: 'EXCLUDED', why: 'Blow Out — a strangler preying on women is the plot, and the nudity is slasher-film exploitation' },
  839369: { flag: 'EXCLUDED', why: 'May December — a depicted sex scene, and the subject is a grooming relationship' },

  // ---- Second pass, 2026-11-07: 37 pending after Paramount+ was added and
  // the Peacock tagging fix brought ~300 titles in. Same calibration.
  // Brotherhood of the Wolf and Dhurandhar: The Revenge are still pending.

  // Kept — war and combat, which the rule keeps however graphic.
  447332: { flag: 'CLEAR', why: 'A Quiet Place — creature survival; both sequels are already CLEAR' },
  324786: { flag: 'CLEAR', why: 'Hacksaw Ridge — WWII combat gore; war violence stays in' },
  2024: { flag: 'CLEAR', why: 'The Patriot — Revolutionary War combat' },
  1369: { flag: 'CLEAR', why: 'Rambo: First Blood Part II — the torture is a POW-camp beat in a war film, the stated exception' },
  11362: { flag: 'CLEAR', why: 'The Count of Monte Cristo (2002) — PG-13 prison-and-revenge adventure; `torture` is the Château d’If imprisonment' },

  // Excluded — sadistic predation.
  10283: { flag: 'EXCLUDED', why: 'Friday the 13th Part VIII — slasher' },
  9730: { flag: 'EXCLUDED', why: 'Friday the 13th: The Final Chapter — slasher' },
  10225: { flag: 'EXCLUDED', why: 'Jason Lives: Friday the 13th Part VI — slasher' },
  10066: { flag: 'EXCLUDED', why: 'House of Wax (2005) — slasher' },
  9373: { flag: 'EXCLUDED', why: 'The Texas Chainsaw Massacre (2003) — slasher, torture, cannibalism' },
  1696: { flag: 'EXCLUDED', why: "The Devil's Rejects — sadistic horror; the subject" },
  413857: { flag: 'EXCLUDED', why: 'Tragedy Girls — teen serial-killer comedy' },
  807: { flag: 'EXCLUDED', why: 'Se7en — serial killer; staged torture-murders are the film' },
  1949: { flag: 'EXCLUDED', why: 'Zodiac — serial killer; a procedural, but so is The Silence of the Lambs, the canonical exclusion' },
  13885: { flag: 'EXCLUDED', why: 'Sweeney Todd — a serial-killer barber and cannibal pies' },
  301365: { flag: 'EXCLUDED', why: 'The Neon Demon — cannibalism and necrophilia' },
  402: { flag: 'EXCLUDED', why: 'Basic Instinct — ice-pick killer and explicit sex; fails both rules' },
  3176: { flag: 'EXCLUDED', why: 'Battle Royale — schoolchildren forced to kill each other, staged as gore spectacle; much further than The Hunger Games' },
  457335: { flag: 'EXCLUDED', why: 'Guns Akimbo — a streamed death game played for gore; the Equalizer lesson, not the Death Race one' },
  345887: { flag: 'EXCLUDED', why: 'The Equalizer 2 — consistent with the family excluding The Equalizer for kills staged as spectacle' },

  // Excluded — occult, demonic, supernatural, and horror-adjacent comedy.
  139038: { flag: 'EXCLUDED', why: 'A Haunted House — demonic possession played for laughs; A Haunted House 2 is already out' },
  4011: { flag: 'EXCLUDED', why: 'Beetlejuice — ghost/afterlife horror-comedy; Ghostbusters precedent' },
  60304: { flag: 'EXCLUDED', why: 'Hansel & Gretel: Witch Hunters — witchcraft' },
  9064: { flag: 'EXCLUDED', why: 'Hellbound: Hellraiser II — demons and torture; Hellraiser is already out' },
  1368314: { flag: 'EXCLUDED', why: 'Passenger (2026) — demonic horror' },
  8913: { flag: 'EXCLUDED', why: 'Pet Sematary — supernatural resurrection horror' },
  805: { flag: 'EXCLUDED', why: "Rosemary's Baby — satanic cult; the subject" },
  1273221: { flag: 'EXCLUDED', why: 'Scary Movie (2026) — slasher parody; Scary Movie is already out' },
  4248: { flag: 'EXCLUDED', why: 'Scary Movie 2 — exorcism parody' },
  4258: { flag: 'EXCLUDED', why: 'Scary Movie 5 — possession parody' },
  273477: { flag: 'EXCLUDED', why: 'Scouts Guide to the Zombie Apocalypse — zombie horror-comedy; Zombieland precedent' },
  882598: { flag: 'EXCLUDED', why: 'Smile — demonic entity horror' },
  1286185: { flag: 'EXCLUDED', why: "The Carpenter's Son — supernatural horror about Jesus's childhood" },

  // Excluded — LGBTQ watchlist.
  752: { flag: 'CLEAR', why: "V for Vendetta — family decision 2026-11-07, reversing my EXCLUDED on the Valerie storyline" },

  // Family decisions 2026-11-07 on the two titles I left pending.
  6312: { flag: 'EXCLUDED', why: 'Brotherhood of the Wolf — family decision' },
  1582770: { flag: 'EXCLUDED', why: 'Dhurandhar: The Revenge — family decision' },

  // Not keyword-nominated; caught while ranking.
  274857: { flag: 'EXCLUDED', why: 'King Arthur: Legend of the Sword — fantasy magic (mages, sorcery, Excalibur); the Black Clover / Harry Potter cluster, despite the Guy Ritchie fit' },
  501170: { flag: 'EXCLUDED', why: 'Doctor Sleep — a cult that tortures children to death, plus supernatural horror' },

  // sexNudity-6 nominations from scripts/manual-batch-2026-11-07b.ts, decided in the same pass.
  1271: { flag: 'EXCLUDED', why: "300 — a depicted Leonidas/Gorgo sex scene and Xerxes' harem orgy; the combat alone would be fine" },
  87502: { flag: 'EXCLUDED', why: 'Flight — opens on a prolonged, sexualised full-frontal hotel-room scene' },

  // ---- Reviewed 2026-11-18 (6 pending). ----
  // Same stricter calibration. Five are the slasher/demonic backlog; the
  // one judgement call is A Knight's Tale.
  9476: { flag: 'CLEAR', why: "A Knight's Tale — PG-13 jousting comedy; the `torture` tag is a stocks-and-pillory beat, not predation" },
  709631: { flag: 'EXCLUDED', why: 'Cobweb — something demonic in the walls preying on a child' },
  10281: { flag: 'EXCLUDED', why: 'Friday the 13th Part VII: The New Blood — slasher; the rest of the series is already out' },
  9731: { flag: 'EXCLUDED', why: 'Friday the 13th: A New Beginning — slasher; same' },
  8922: { flag: 'EXCLUDED', why: 'Jeepers Creepers — a creature hunting people for body parts; slasher in form, and when in doubt, exclude' },
  13567: { flag: 'EXCLUDED', why: 'Sleepaway Camp — slasher' },

  // Not keyword-nominated; caught while picking the 2026-11-18 scoring batch.
  // Each follows a precedent the family has already set.
  4256: { flag: 'EXCLUDED', why: 'Scary Movie 3 — horror parody; Scary Movie, 2, 5 and the 2026 film are already out' },
  2640: { flag: 'EXCLUDED', why: 'Heathers — a teen serial-killer black comedy; Tragedy Girls, its descendant, was excluded 2026-11-07' },
  2270: { flag: 'EXCLUDED', why: 'Stardust — witches and spell-casting; the fantasy-magic cluster (Harry Potter, Black Clover, King Arthur: Legend of the Sword)' },
  978796: { flag: 'EXCLUDED', why: 'Bagman — a boogeyman that abducts children; predation on the helpless, plus supernatural horror' },
  6073: { flag: 'EXCLUDED', why: "The Mexican — Gandolfini's hitman is gay and it is a discussed, named storyline; meets the 2026-10-17 bar" },

  // sexNudity-6 nominations from scripts/manual-batch-2026-11-18.ts, decided in the same pass.
  12613: { flag: 'EXCLUDED', why: "Street Fighter II: The Animated Movie — Chun-Li's shower scene is voyeuristic nudity staged for the viewer; the Animal House precedent" },
  62215: { flag: 'EXCLUDED', why: 'Melancholia — a depicted sex scene on the golf course; the nude moonbathing alone might pass, the sex does not' },

  // ---- 2026-11-19: decisions on the 386-title scoring batch ----
  // (scripts/manual-batch-2026-11-19.ts). Scored by four sub-agents
  // against one calibration table; every call below was made in the main
  // session on the stricter calibration. The family's own LIKED ratings
  // outrank a score (the KPop Demon Hunters precedent). Two sexNudity-6
  // titles are left pending because the scores are low-confidence and I
  // could not judge them: Office Romance (2026) and Under Suspicion (1991).
  // The family ruled on both the same day: exclude.
  1358005: { flag: 'EXCLUDED', why: 'Office Romance — family decision 2026-11-19; sexNudity 6 on a low-confidence estimate' },
  26850: { flag: 'EXCLUDED', why: 'Under Suspicion — family decision 2026-11-19; sexNudity 6 on a low-confidence estimate' },

  // sexNudity 6 — kept.
  339846: { flag: 'CLEAR', why: 'Baywatch — comic male nudity on a corpse, no sex scene depicted; the Balls Up carve-out' },
  1612018: { flag: 'CLEAR', why: 'Jackass: Best and Last — stunt nudity, not sexual; the Balls Up carve-out (score is a low-confidence estimate)' },
  646380: { flag: 'CLEAR', why: 'Don\'t Look Up — the family has already watched it and rated it LIKED; their rating outranks the score' },
  222935: { flag: 'CLEAR', why: 'The Fault in Our Stars — rated LIKED by the family; a brief, non-explicit love scene' },
  11036: { flag: 'CLEAR', why: 'The Notebook — rated LIKED by the family; their rating outranks the score' },

  // sexNudity 6 — excluded. The family's line: sex scenes out, non-sexual nudity can stay.
  65: { flag: 'EXCLUDED', why: '8 Mile — a depicted sex scene in the factory' },
  431530: { flag: 'EXCLUDED', why: 'A Bad Moms Christmas — crude sexual content is its mode, including a stripper contest' },
  340837: { flag: 'EXCLUDED', why: 'A Cure for Wellness — nudity, an attempted rape and an incest plot' },
  537915: { flag: 'EXCLUDED', why: 'After — depicted sex; every other After film is already out' },
  197: { flag: 'EXCLUDED', why: 'Braveheart — a love scene with nudity, and Prince Edward\'s companion is a named storyline; fails both the sex and the LGBTQ bar' },
  1272149: { flag: 'EXCLUDED', why: 'Bridget Jones: Mad About the Boy — depicted sex scenes' },
  795: { flag: 'EXCLUDED', why: 'City of Angels — a love scene with nudity' },
  24099: { flag: 'EXCLUDED', why: 'Dreamscape — a depicted sex scene' },
  1042834: { flag: 'EXCLUDED', why: 'Eden — a sexual assault and nudity' },
  275: { flag: 'EXCLUDED', why: 'Fargo — brief depicted sex scenes' },
  8009: { flag: 'EXCLUDED', why: 'Highlander — a love scene with nudity' },
  644495: { flag: 'EXCLUDED', why: 'House of Gucci — depicted sex scenes' },
  109431: { flag: 'EXCLUDED', why: 'Identity Thief — a comic sex scene with partial nudity — comic is still depicted' },
  37958: { flag: 'EXCLUDED', why: 'Immortals — a sex scene with nudity' },
  1052280: { flag: 'EXCLUDED', why: 'It\'s What\'s Inside — body-swapped guests hooking up at the party' },
  4964: { flag: 'EXCLUDED', why: 'Knocked Up — depicted sex scenes and a graphic birth scene' },
  10861: { flag: 'EXCLUDED', why: 'Maximum Risk — a sex scene with nudity' },
  884605: { flag: 'EXCLUDED', why: 'No Hard Feelings — built on paying a woman to seduce a 19-year-old; the nudity sits inside that premise' },
  496243: { flag: 'EXCLUDED', why: 'Parasite — the couch sex scene, clothed but explicit' },
  1662: { flag: 'EXCLUDED', why: 'State of Grace — a depicted sex scene' },
  912908: { flag: 'EXCLUDED', why: 'Strays — crude sexual gags are the mode (already NOT_INTERESTED)' },
  8363: { flag: 'EXCLUDED', why: 'Superbad — an interrupted sex scene involving a teenage character' },
  76493: { flag: 'EXCLUDED', why: 'The Dictator — crude sexual humour throughout; the Borat precedent' },
  379149: { flag: 'EXCLUDED', why: 'The Foreigner — a sex scene with nudity' },
  18785: { flag: 'EXCLUDED', why: 'The Hangover — comic nudity, and the credit-sequence photos depict sexual acts; the sequel scores 7' },
  843527: { flag: 'EXCLUDED', why: 'The Idea of You — several depicted sex scenes' },
  254904: { flag: 'EXCLUDED', why: 'The November Man — a sex scene with nudity' },
  50619: { flag: 'EXCLUDED', why: 'The Twilight Saga: Breaking Dawn - Part 1 — the honeymoon sex scene (already NOT_INTERESTED)' },
  1541: { flag: 'EXCLUDED', why: 'Thelma & Louise — the motel sex scene and an attempted rape' },
  597: { flag: 'EXCLUDED', why: 'Titanic — the nude portrait sitting and the car sex scene' },
  1621: { flag: 'EXCLUDED', why: 'Trading Places — extended topless nudity staged to tempt; the Animal House precedent' },
  138832: { flag: 'EXCLUDED', why: 'We\'re the Millers — a strip scene and comic graphic nudity' },
  1592: { flag: 'EXCLUDED', why: 'Primal Fear — the videotape the plot turns on shows coerced sexual abuse of minors' },

  // Not nominated by keywords; flagged by the scorers or caught in review.
  283366: { flag: 'EXCLUDED', why: 'Miss Peregrine\'s Home for Peculiar Children — children with magical powers and time-bending ymbrynes; the fantasy-magic cluster' },
  1729: { flag: 'EXCLUDED', why: 'The Forbidden Kingdom — sorcery, immortals, a witch and the Monkey King\'s staff drive it; fantasy magic, despite the Jet Li fit' },
  2758: { flag: 'EXCLUDED', why: 'Addams Family Values — macabre horror-comedy; the Beetlejuice precedent' },
  2907: { flag: 'EXCLUDED', why: 'The Addams Family — macabre horror-comedy with a seance; the Beetlejuice precedent' },
  9374: { flag: 'EXCLUDED', why: 'Death Becomes Her — horror-comedy built on a magic immortality potion' },
  593643: { flag: 'EXCLUDED', why: 'The Menu — killings staged as courses of a meal' },
  46838: { flag: 'EXCLUDED', why: 'Tucker and Dale vs. Evil — slasher parody; the Scary Movie precedent' },
  1265063: { flag: 'EXCLUDED', why: 'After the Hunt — a partner\'s gender identity is a named storyline' },
  11529: { flag: 'EXCLUDED', why: 'Sweet Home Alabama — Bobby Ray\'s coming out is a recurring subplot, more than a single line' },
  340102: { flag: 'EXCLUDED', why: 'The New Mutants — a central same-sex romance, plus demonic imagery' },
  511809: { flag: 'EXCLUDED', why: 'West Side Story — Anybodys\'s gender identity is a recurring thread' },
  9529: { flag: 'EXCLUDED', why: 'Candyman — a summoned vengeful spirit; supernatural slasher' },
  1246049: { flag: 'EXCLUDED', why: 'Dracula — damnation and vampirism after renouncing God' },
  9030: { flag: 'EXCLUDED', why: 'The Eye — ghost horror; The Ring precedent' },
  790: { flag: 'EXCLUDED', why: 'The Fog — vengeful revenant ghosts; The Ring precedent' },
  1970: { flag: 'EXCLUDED', why: 'The Grudge — curse and vengeful-ghost horror; The Ring precedent' },
  2637: { flag: 'EXCLUDED', why: 'The Mothman Prophecies — paranormal horror' },
  13310: { flag: 'EXCLUDED', why: 'Let the Right One In — child-vampire horror' },
  6977: { flag: 'EXCLUDED', why: 'No Country for Old Men — Chigurh preys on innocents; consistent with Zodiac and The Silence of the Lambs' },
  1084187: { flag: 'EXCLUDED', why: 'Pretty Lethal — young women hunted at an isolated inn; low-confidence score, excluded on when-in-doubt' },
  500: { flag: 'EXCLUDED', why: 'Reservoir Dogs — the ear-cutting torture of a bound policeman is the centrepiece' },
  8374: { flag: 'EXCLUDED', why: 'The Boondock Saints — ritualised executions staged as set pieces; the Equalizer lesson' },
  241848: { flag: 'EXCLUDED', why: 'The Guest — a psychopath picking off a family and townspeople' },
  111: { flag: 'EXCLUDED', why: 'Scarface — the chainsaw torture scene; consistent with Casino and Reservoir Dogs' },
  23483: { flag: 'EXCLUDED', why: 'Kick-Ass — a man burned alive on a livestream, plus torture; the Guns Akimbo precedent' },
  5548: { flag: 'EXCLUDED', why: 'RoboCop — Murphy\'s prolonged execution is sadism staged for the viewer' },

  // ---- 2026-11-19, second batch: the 110 off-streaming titles. ----
  // These still show on the dashboard as "availability unknown", so they
  // needed scores; the skill's query had filtered them out. Kept despite a
  // scorer's flag: Tremors 1 and 2 (creature threat), The World's End,
  // The Scorpion King, and the Blade films (vampire action, consistent with
  // Underworld). Get Out was flagged but is rated LIKED.
  // Hot Fuzz was flagged too, but it already has a CLEAR from 2026-09-11
  // (a Dark Knight-style false positive), and that decision stands.

  // sexNudity 6 — kept.
  193893: { flag: 'CLEAR', why: 'Let\'s Be Cops — comic full-frontal nudity with no sex scene; the Balls Up / Baywatch carve-out' },

  // sexNudity 6 — excluded.
  126889: { flag: 'EXCLUDED', why: 'Alien: Covenant — a brief shower sex scene' },
  535: { flag: 'EXCLUDED', why: 'Flashdance — a sex scene and topless dancers' },
  80038: { flag: 'EXCLUDED', why: 'Friends with Kids — depicted sex scenes' },
  755: { flag: 'EXCLUDED', why: 'From Dusk Till Dawn — vampire horror-comedy, Richie preying on a hostage, strip-club nudity' },
  460071: { flag: 'EXCLUDED', why: 'Lizzie — a sex scene, a depicted rape, and the central romance is the subject' },
  195589: { flag: 'EXCLUDED', why: 'Neighbors — a depicted sex scene and topless party nudity' },
  340666: { flag: 'EXCLUDED', why: 'Nocturnal Animals — the abduction, rape and murder of a mother and daughter' },
  15764: { flag: 'EXCLUDED', why: 'Sophie\'s Choice — depicted sex scenes' },
  6957: { flag: 'EXCLUDED', why: 'The 40 Year-Old Virgin — built on sex, with several sexual encounters on screen; Knocked Up and Superbad are out' },
  9426: { flag: 'EXCLUDED', why: 'The Fly — a sex scene alongside the body horror' },
  604: { flag: 'EXCLUDED', why: 'The Matrix Reloaded — the sex scene intercut with the rave (already DISLIKED)' },
  239678: { flag: 'EXCLUDED', why: 'This Is Where I Leave You — the opening walk-in on an affair in progress' },
  1903: { flag: 'EXCLUDED', why: 'Vanilla Sky — depicted sex scenes' },
  50647: { flag: 'EXCLUDED', why: 'Wanderlust — constant nudity inside a free-love premise; the No Hard Feelings reasoning' },

  // Flagged by the scorers; excluded on existing precedent.
  169917: { flag: 'EXCLUDED', why: 'A Walk Among the Tombstones — serial killers abducting, torturing and dismembering women; the Zodiac precedent' },
  993784: { flag: 'EXCLUDED', why: 'Lisa Frankenstein — horror-comedy' },
  58151: { flag: 'EXCLUDED', why: 'Fright Night — vampire horror-comedy' },
  787747: { flag: 'EXCLUDED', why: 'Shell — body-horror satire; low-confidence score, excluded on when-in-doubt' },
  11618: { flag: 'EXCLUDED', why: 'The Haunting — ghost horror; The Ring precedent' },
  417384: { flag: 'EXCLUDED', why: 'Scary Stories to Tell in the Dark — curse and ghost horror' },
  564: { flag: 'EXCLUDED', why: 'The Mummy — resurrection by incantation from the Book of the Dead, curses and plagues; occult and fantasy magic' },
  1734: { flag: 'EXCLUDED', why: 'The Mummy Returns — same as The Mummy' },
  854: { flag: 'EXCLUDED', why: 'The Mask — a magic mask holding Loki\'s spirit is the whole premise; fantasy magic' },
  353491: { flag: 'EXCLUDED', why: 'The Dark Tower — a sorcerer villain and magic at the centre' },
  18823: { flag: 'EXCLUDED', why: 'Clash of the Titans — the Stygian witches, Hades\' sorcery and djinn magic; fantasy magic' },
  522938: { flag: 'EXCLUDED', why: 'Rambo: Last Blood — trap kills staged as spectacle; the Equalizer lesson' },
  9718: { flag: 'EXCLUDED', why: 'Talladega Nights: The Ballad of Ricky Bobby — Jean Girard\'s sexuality and marriage are a running storyline' },

  // ---- Reviewed 2026-12-14 (28 pending). ----
  //
  // Judged on the 2026-10-17 calibration. Three stay pending: Instant Family
  // and Spotlight (single `lgbt` tag each; whether a support-group couple or
  // two survivors' testimony clears the family's bar is their call, not
  // mine), plus Send Help (a 2026 Raimi survival thriller I could not judge
  // honestly) — all hidden until decided.

  // Kept.
  865: { flag: 'CLEAR', why: 'The Running Man (1987) — dystopian-contest threat; the Hunger Games / Death Race precedent, and the 2025 remake is already in the pool' },

  // Excluded — sadistic predation.
  1637705: { flag: 'EXCLUDED', why: '#Cult — slasher; an unknown 2026 title, excluded on when-in-doubt' },
  913290: { flag: 'EXCLUDED', why: 'Barbarian — a captive-breeding predator in a basement; preying on the helpless is the premise' },
  16938: { flag: 'EXCLUDED', why: 'Black Christmas (1974) — slasher' },
  44214: { flag: 'EXCLUDED', why: 'Black Swan — psychological horror with self-mutilation, plus a same-sex sex scene' },
  55846: { flag: 'EXCLUDED', why: 'Blitz — a serial killer targeting police; the co-lead\'s sexuality is a named part of his character' },
  24: { flag: 'EXCLUDED', why: 'Kill Bill: Vol. 1 — the comatose-Bride rape setup and staged dismemberment; the Reservoir Dogs / Pulp Fiction precedent' },
  393: { flag: 'EXCLUDED', why: 'Kill Bill: Vol. 2 — buried alive, an eye plucked out; same Tarantino precedent' },
  432836: { flag: 'EXCLUDED', why: 'Memoir of a Murderer — a serial killer is the protagonist' },
  249397: { flag: 'EXCLUDED', why: 'Nymphomaniac: Vol. II — explicit sex and sexual violence are the subject' },
  581526: { flag: 'EXCLUDED', why: 'Deliver Us from Evil (2020) — organ-harvesting traffickers and a butcher-knife villain, and Yui is a trans woman with a storyline' },

  // Excluded — occult, demonic and satanic material.
  1291595: { flag: 'EXCLUDED', why: 'Insidious: Out of the Further — demonic; the family rated the Insidious films TOO_INAPPROPRIATE' },
  1304313: { flag: 'EXCLUDED', why: 'Lee Cronin\'s The Mummy — possession and demon horror' },
  1226578: { flag: 'EXCLUDED', why: 'Longlegs — satanic serial-killer horror; fails both halves of the rule' },
  217787: { flag: 'EXCLUDED', why: 'Paranormal Whacktivity — demon parody; horror-adjacent comedy is out on the Zombieland precedent' },
  6435: { flag: 'EXCLUDED', why: 'Practical Magic — witchcraft and a possession are the plot; the fantasy-magic line' },
  1266127: { flag: 'EXCLUDED', why: 'Ready or Not: Here I Come — satanic cult sequel; Ready or Not is already excluded' },
  1292695: { flag: 'EXCLUDED', why: 'They Will Kill You — satanic cult and gore' },

  // Excluded — LGBTQ watchlist, central or a named storyline.
  258480: { flag: 'EXCLUDED', why: 'Carol — central romance' },
  152532: { flag: 'EXCLUDED', why: 'Dallas Buyers Club — Rayon is a central storyline; also sex scenes' },
  1149504: { flag: 'EXCLUDED', why: 'Honey Don\'t! — the lead\'s lesbian relationships are the subject, with sex scenes' },
  1422041: { flag: 'EXCLUDED', why: 'LA BOLA NEGRA — gay theme is the subject' },
  1050035: { flag: 'EXCLUDED', why: 'Monster (2023) — the two boys\' relationship is the heart of the film' },
  223702: { flag: 'EXCLUDED', why: 'Sausage Party — the lesbian taco storyline and the food orgy' },
  1213: { flag: 'EXCLUDED', why: 'The Talented Mr. Ripley — Ripley\'s sexuality is central, and he murders' },

  // sexNudity 6 after scripts/manual-batch-2026-12-14.ts — all sexual
  // rather than incidental, so the Hit Man precedent, not Schindler's List.
  484247: { flag: 'EXCLUDED', why: 'A Simple Favor — several sex scenes and an incest backstory' },
  369885: { flag: 'EXCLUDED', why: 'Allied — the sandstorm car sex scene; the Munich reasoning' },
  1620: { flag: 'EXCLUDED', why: 'Hitman (2007) — Kurylenko nudity in a sexualised scene' },
  82633: { flag: 'EXCLUDED', why: 'Lawless — the nudity is a seduction scene; also a throat-slashing and implied castration' },
  72105: { flag: 'EXCLUDED', why: 'Ted — sex-driven humour and prostitutes; Superbad and The Hangover are out at the same score' },
  214756: { flag: 'EXCLUDED', why: 'Ted 2 — same as Ted' },
  409: { flag: 'EXCLUDED', why: 'The English Patient — the affair is played through sex scenes with nudity' },
  296099: { flag: 'EXCLUDED', why: 'Vacation (2015) — built on sexual gags; the 40-Year-Old Virgin reasoning' },

  // Nominated while scoring (no keyword flag), excluded on existing precedent.
  68735: { flag: 'EXCLUDED', why: 'Warcraft — Gul\'dan\'s fel magic draining captives\' lives is the engine of the plot; the Conan / Clash of the Titans fantasy-magic line' },
  205584: { flag: 'EXCLUDED', why: 'Gods of Egypt — warring gods and underworld sorcery; Clash of the Titans precedent' },
  10866: { flag: 'EXCLUDED', why: 'Joy Ride (2001) — a psychopathic trucker stalking and tormenting young travellers; the D-Tox / Disturbia stalker register' },
  144336: { flag: 'EXCLUDED', why: 'Sabotage — agents found gutted and pinned to a ceiling; kills staged as gore spectacle, the Equalizer lesson' },

  // ---- Family decisions 2026-12-18 on two of the three left pending. ----
  // Send Help stays pending: the family doesn't know it either.
  491418: { flag: 'CLEAR', why: 'Instant Family — family decision 2026-12-18' },
  // Not a content-rule call: the family has already seen it and doesn't want
  // it recommended again. EXCLUDED is simply the switch that keeps it hidden.
  314365: { flag: 'EXCLUDED', why: 'Spotlight — family decision 2026-12-18: already seen, not wanted again (not a content-rule exclusion)' },

}

async function main() {
  const apply = process.argv.includes('--apply')

  const titles = await prisma.title.findMany({
    select: { id: true, tmdbId: true, name: true, year: true, mpaaRating: true, keywords: true, contentFlag: true, providers: true, contentScore: { select: { sexNudity: true } } },
    orderBy: { name: 'asc' },
  })

  const annotated = titles.map((t) => ({
    ...t,
    triggers: findExclusionTriggers(t.keywords),
    nomination: findScoreNomination(t.contentScore),
  }))

  const undecided = annotated.filter((t) => t.contentFlag === null && !VERDICTS[t.tmdbId])

  // Nominated for a human decision: keyword hits, plus scores at the
  // review threshold, where the number cannot tell sexual content apart
  // from non-sexual nudity.
  const pending = undecided.filter((t) => t.triggers.length > 0 || t.nomination?.kind === 'REVIEW')

  // Hidden by the score rule alone. These need no decision to take
  // effect — they are listed so a wrong one can be overridden with an
  // explicit CLEAR rather than staying invisible.
  const autoExcluded = undecided.filter((t) => t.nomination?.kind === 'AUTO_EXCLUDE' && t.triggers.length === 0)

  const flaggedCount = annotated.filter((t) => t.triggers.length > 0 || t.nomination !== null).length
  console.log(`catalog=${titles.length}  flagged=${flaggedCount}  pending=${pending.length}  auto-excluded=${autoExcluded.length}`)

  const describe = (t: (typeof annotated)[number]) => {
    const parts = t.triggers.map((x) => x.keyword)
    if (t.nomination) parts.push(`sexNudity ${t.nomination.value}`)
    return parts.join(', ')
  }

  if (autoExcluded.length > 0) {
    console.log(`\nAUTO-EXCLUDED by score (>= ${SEX_NUDITY_AUTO_EXCLUDE}) — hidden already, no decision needed:`)
    for (const t of autoExcluded) {
      console.log(`  [${t.providers.length > 0 ? 'streaming' : 'dormant  '}] ${t.name} (${t.year ?? '?'}) — sexNudity ${t.nomination!.value}  tmdbId ${t.tmdbId}`)
    }
    console.log('  Override any of these with an explicit CLEAR verdict if the score is wrong.')
  }

  if (pending.length === 0) {
    console.log('\nNothing pending review.')
  } else {
    console.log(`\nPENDING REVIEW (${pending.length}) — hidden from the dashboard, awaiting a decision:`)
    console.log(`  (a sexNudity score of ${SEX_NUDITY_REVIEW} lands here because the number cannot`)
    console.log(`   distinguish a sex scene from non-sexual nudity — judge the film, not the score)`)
    for (const t of pending) {
      const shown = t.providers.length > 0 ? 'streaming' : 'dormant  '
      console.log(`  [${shown}] ${t.name} (${t.year ?? '?'}) [${t.mpaaRating ?? 'unrated'}] — ${describe(t)}`)
      console.log(`             tmdbId ${t.tmdbId}`)
    }
    console.log('\nAdd each to VERDICTS with a reason, then re-run with --apply.')
  }

  const toWrite = titles.filter((t) => VERDICTS[t.tmdbId] && t.contentFlag !== VERDICTS[t.tmdbId].flag)
  if (toWrite.length > 0) {
    console.log(`\nVERDICTS to write (${toWrite.length}):`)
    for (const t of toWrite) console.log(`  ${VERDICTS[t.tmdbId].flag.padEnd(8)} ${t.name} — ${VERDICTS[t.tmdbId].why}`)
  }

  const missing = Object.keys(VERDICTS).filter((id) => !titles.some((t) => t.tmdbId === Number(id)))
  if (missing.length > 0) console.log(`\nNote: VERDICTS ids not in catalog (dropped by the weekly prune?): ${missing.join(', ')}`)

  if (!apply) {
    console.log('\nDry run — re-run with --apply to write verdicts.')
    return
  }

  for (const t of toWrite) {
    await prisma.title.update({ where: { id: t.id }, data: { contentFlag: VERDICTS[t.tmdbId].flag } })
  }
  console.log(`\nWrote ${toWrite.length} verdict(s). ${pending.length} still pending.`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
