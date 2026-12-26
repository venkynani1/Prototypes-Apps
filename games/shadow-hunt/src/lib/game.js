import { store, inc, union, newId } from './store.js'

/* ---------------- Defaults & helpers ---------------- */
export const DEFAULT_CONFIG = {
  status: 'lobby',            // lobby | running | ended
  phaseOverride: null,        // loot | combat | final (admin skip)
  startedAt: null,
  durationMin: 50,
  lootMin: 28,
  combatMin: 12,              // final circle = remaining time
  squadSize: 4,
  challengesPerScan: 2,
  visitPoints: 5,
  skipPenalty: 10,
  stealPoints: 15,
  downSeconds: 120,
  finalCount: 0,
  adminPinHash: null,
}
export const FINAL_BONUS = [60, 45, 35, 25, 20, 15, 10]
export const SQUAD_COLORS = ['#ff4d6d', '#4dabf7', '#51cf66', '#fcc419', '#cc5de8', '#ff922b', '#22b8cf', '#f06595',
  '#94d82d', '#845ef7', '#20c997', '#fab005', '#e64980', '#5c7cfa', '#ffa94d', '#63e6be']

export const cfgOf = (g) => ({ ...DEFAULT_CONFIG, ...(g || {}) })

export function normalize(s) {
  return String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim()
}

export async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const answerHash = (cid, answer) => sha(`${cid}|${normalize(answer)}`)
// Players only ever see the hash; the printable code lives in the admin-only "secrets" collection
export const locCodeHash = (code) => sha(`loc|${String(code || '').trim().toUpperCase()}`)

export async function saveChallenge(id, { q, cat, type, options, answer, points, locationId, active = true }) {
  const cid = id || newId()
  const answers = type === 'mcq' ? [String(options[Number(answer)] ?? '')] : String(answer).split('|').map((a) => a.trim()).filter(Boolean)
  if (!q.trim() || !answers.length || !answers[0]) throw new Error('Question and answer are required.')
  const answerHashes = await Promise.all(answers.map((a) => answerHash(cid, a)))
  await store.set('challenges', cid, {
    q: q.trim(), cat: cat || 'General', type, options: type === 'mcq' ? options.map((o) => String(o).trim()).filter(Boolean) : [],
    answerHashes, points: Number(points) || 10, locationId: locationId || null, active,
  })
  await store.set('answerKeys', cid, { answer: type === 'mcq' ? String(answer) : String(answer) })
  return cid
}

export function randomCode(len = 6) {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const a = crypto.getRandomValues(new Uint32Array(len))
  return [...a].map((n) => chars[n % chars.length]).join('')
}

export function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

/* ---------------- Phases ---------------- */
export function phaseInfo(game, now = Date.now()) {
  const c = cfgOf(game)
  if (c.status !== 'running' || !c.startedAt) return { phase: c.status === 'ended' ? 'ended' : 'lobby', endsAt: null }
  const t0 = c.startedAt
  const lootEnd = t0 + c.lootMin * 60000
  const combatEnd = lootEnd + c.combatMin * 60000
  const gameEnd = t0 + c.durationMin * 60000
  if (now < lootEnd) return { phase: 'loot', endsAt: lootEnd }
  if (now < combatEnd) return { phase: 'combat', endsAt: combatEnd }
  if (now < gameEnd) return { phase: 'final', endsAt: gameEnd }
  return { phase: 'ended', endsAt: gameEnd }
}

export const PHASE_LABEL = {
  lobby: 'Lobby', loot: 'Phase 1 · Loot & Solve', combat: 'Phase 2 · Combat', final: 'Phase 3 · Final Circle', ended: 'Game Over',
}

/* ---------------- Session (one player per phone) ---------------- */
export function getMe() {
  const raw = sessionStorage.getItem('sh_me') || localStorage.getItem('sh_me')
  try { return raw ? JSON.parse(raw) : null } catch { return null }
}
export function setMe(me) {
  const raw = me ? JSON.stringify(me) : ''
  if (me) { sessionStorage.setItem('sh_me', raw); localStorage.setItem('sh_me', raw) }
  else { sessionStorage.removeItem('sh_me'); localStorage.removeItem('sh_me') }
}

async function logEvent(text, kind = 'info') {
  try { await store.add('events', { text, kind, at: Date.now() }) } catch { /* non-critical */ }
}

/* ---------------- Squads & players ---------------- */
export async function createSquad(playerName, squadName) {
  const game = cfgOf(await store.get('config', 'game'))
  if (game.status === 'ended') throw new Error('The game has ended.')
  const squads = await store.list('squads')
  if (squads.some((s) => normalize(s.name) === normalize(squadName))) throw new Error('That squad name is taken.')
  const pid = newId()
  const sid = newId()
  const code = randomCode(4)
  await store.set('players', pid, { name: playerName.trim(), squadId: sid, downUntil: 0, knocks: 0, createdAt: Date.now() })
  await store.set('squads', sid, {
    name: squadName.trim(), code, color: SQUAD_COLORS[squads.length % SQUAD_COLORS.length],
    members: [{ id: pid, name: playerName.trim() }], points: 0, visited: [], attempted: [],
    target: null, startLocationId: null, round: null, lastResult: null, finalRank: null, knocks: 0, createdAt: Date.now(),
  })
  await logEvent(`${squadName.trim()} squad formed`, 'join')
  const me = { pid, sid, name: playerName.trim() }
  setMe(me)
  return me
}

export async function joinSquad(playerName, code) {
  const squads = await store.list('squads')
  const squad = squads.find((s) => s.code === code.trim().toUpperCase())
  if (!squad) throw new Error('No squad with that code. Check with your squad leader.')
  const pid = newId()
  await store.transact(async (tx) => {
    const game = cfgOf(await tx.get('config', 'game'))
    const s = await tx.get('squads', squad.id)
    if (s.members.length >= game.squadSize) throw new Error(`${s.name} is full (${game.squadSize} players).`)
    tx.set('players', pid, { name: playerName.trim(), squadId: squad.id, downUntil: 0, knocks: 0, createdAt: Date.now() })
    tx.update('squads', squad.id, { members: [...s.members, { id: pid, name: playerName.trim() }] })
  })
  await logEvent(`${playerName.trim()} joined ${squad.name}`, 'join')
  const me = { pid, sid: squad.id, name: playerName.trim() }
  setMe(me)
  return me
}

export async function leaveSquad(me) {
  await store.transact(async (tx) => {
    const s = await tx.get('squads', me.sid)
    if (s) tx.update('squads', me.sid, { members: s.members.filter((m) => m.id !== me.pid) })
  })
  await store.del('players', me.pid)
  setMe(null)
}

/* ---------------- Locations & targets ---------------- */
const playable = (locs) => locs.filter((l) => l.type !== 'final' && l.active !== false)

export function pickNextTarget(squad, locations, squads) {
  const options = playable(locations).filter((l) => !(squad.visited || []).includes(l.id) && l.id !== squad.target)
  if (!options.length) return null
  // prefer the location fewest other squads are heading to, to spread squads out
  const load = {}
  squads.forEach((s) => { if (s.id !== squad.id && s.target) load[s.target] = (load[s.target] || 0) + 1 })
  const min = Math.min(...options.map((l) => load[l.id] || 0))
  const best = options.filter((l) => (load[l.id] || 0) === min)
  return shuffle(best)[0].id
}

export async function startGame() {
  const [locations, squads, game] = await Promise.all([store.list('locations'), store.list('squads'), store.get('config', 'game')])
  const play = playable(locations)
  const starts = play.filter((l) => l.type === 'start')
  const pool = shuffle(starts.length ? starts : play)
  if (!pool.length) throw new Error('Add at least one start or challenge location first.')
  if (!locations.some((l) => l.type === 'final')) throw new Error('Add a final-circle location first.')
  const active = squads.filter((s) => s.members?.length)
  for (let i = 0; i < active.length; i++) {
    const loc = pool[i % pool.length]
    await store.update('squads', active[i].id, {
      startLocationId: loc.id, target: loc.id, visited: [], attempted: [], round: null, lastResult: null,
      points: 0, finalRank: null, knocks: 0,
    })
  }
  for (const p of await store.list('players')) await store.update('players', p.id, { downUntil: 0, knocks: 0, hitBy: {} })
  await store.set('config', 'game', { ...cfgOf(game), status: 'running', startedAt: Date.now(), phaseOverride: null, finalCount: 0 })
  await logEvent('The hunt has begun! Squads, head to your secret start locations.', 'phase')
}

/* ---------------- Location scan ---------------- */
// result: {ok:boolean, msg:string}
// ctx: {locations, challenges} the phone already has live (saves database reads)
export async function scanLocation(me, code, ctx = {}) {
  const [game, locations, challenges] = await Promise.all([
    store.get('config', 'game'), ctx.locations?.length ? ctx.locations : store.list('locations'),
    ctx.challenges?.length ? ctx.challenges : store.list('challenges'),
  ])
  const { phase } = phaseInfo(game)
  const codeHash = await locCodeHash(code)
  const loc = locations.find((l) => l.codeHash === codeHash)
  if (!loc) return { ok: false, msg: "That code doesn't match any location." }
  if (phase === 'lobby') return { ok: false, msg: `You found ${loc.name}! Wait for the game to start.` }
  if (phase === 'ended') return { ok: false, msg: 'The game is over.' }
  if (loc.type === 'final') return finalCheckin(me, loc, phase)
  if (phase !== 'loot') return { ok: false, msg: 'Loot phase is over. No more challenges; check your screen for the current phase.' }

  const cfg = cfgOf(game)
  const squads = await store.list('squads') // for spreading squads across spots
  return store.transact(async (tx) => {
    const squad = await tx.get('squads', me.sid)
    if (!squad) return { ok: false, msg: 'Your squad was not found.' }
    if (squad.round) return { ok: true, msg: 'Finish your current challenges first.' }
    const sqName = squad.name
    if ((squad.visited || []).includes(loc.id)) return { ok: false, msg: `Your squad already cleared ${loc.name}.` }
    if (squad.target !== loc.id) {
      const t = locations.find((l) => l.id === squad.target)
      return { ok: false, msg: `Wrong place. Your target is ${t ? t.name : 'shown on your screen'}.` }
    }
    const attempted = new Set(squad.attempted || [])
    const fresh = (list) => shuffle(list.filter((c) => !attempted.has(c.id) && c.active !== false))
    const items = [...fresh(challenges.filter((c) => c.locationId === loc.id)), ...fresh(challenges.filter((c) => !c.locationId))]
      .slice(0, cfg.challengesPerScan).map((c) => c.id)
    if (!items.length) {
      const next = pickNextTarget({ ...squad, visited: [...(squad.visited || []), loc.id] }, locations, squads)
      tx.update('squads', squad.id, {
        points: (squad.points || 0) + cfg.visitPoints, visited: [...(squad.visited || []), loc.id], target: next,
        lastResult: { locName: loc.name, earned: cfg.visitPoints, correct: 0, total: 0, at: Date.now() },
      })
      return { ok: true, msg: `+${cfg.visitPoints} for reaching ${loc.name}!`, sqName }
    }
    tx.update('squads', squad.id, {
      points: (squad.points || 0) + cfg.visitPoints,
      round: { locId: loc.id, locName: loc.name, items, answers: {}, startedAt: Date.now(), earned: cfg.visitPoints },
    })
    return { ok: true, msg: `+${cfg.visitPoints} for reaching ${loc.name}! Solve ${items.length} challenge${items.length > 1 ? 's' : ''}.`, sqName }
  }).then(async (r) => { if (r.sqName) await logEvent(`${r.sqName} reached ${loc.name}`, 'loot'); return r })
}

export async function submitAnswer(me, challenge, answer, ctx = {}) {
  const hash = await answerHash(challenge.id, answer)
  const correct = (challenge.answerHashes || []).includes(hash)
  const [locations, squads] = await Promise.all([ctx.locations?.length ? ctx.locations : store.list('locations'), store.list('squads')])
  return store.transact(async (tx) => {
    const squad = await tx.get('squads', me.sid)
    const round = squad?.round
    if (!round || !round.items.includes(challenge.id)) return { ok: false, msg: 'This challenge is no longer active.' }
    if (round.answers[challenge.id]) return { ok: false, msg: `${round.answers[challenge.id].by} already answered this one.` }
    const pts = correct ? Number(challenge.points || 10) : 0
    const answers = { ...round.answers, [challenge.id]: { correct, by: me.name, pts } }
    const earned = (round.earned || 0) + pts
    const patch = { points: (squad.points || 0) + pts, attempted: [...new Set([...(squad.attempted || []), challenge.id])] }
    if (Object.keys(answers).length >= round.items.length) {
      const visited = [...(squad.visited || []), round.locId]
      patch.visited = visited
      patch.round = null
      patch.target = pickNextTarget({ ...squad, visited }, locations, squads)
      patch.lastResult = {
        locName: round.locName, earned, total: round.items.length,
        correct: Object.values(answers).filter((a) => a.correct).length, at: Date.now(),
      }
    } else {
      patch.round = { ...round, answers, earned }
    }
    tx.update('squads', squad.id, patch)
    return { ok: true, correct, pts }
  })
}

export async function skipTarget(me) {
  const [game, locations, squads] = await Promise.all([store.get('config', 'game'), store.list('locations'), store.list('squads')])
  const cfg = cfgOf(game)
  return store.transact(async (tx) => {
    const squad = await tx.get('squads', me.sid)
    if (!squad?.target || squad.round) return
    const next = pickNextTarget(squad, locations, squads)
    tx.update('squads', squad.id, {
      target: next, points: Math.max(0, (squad.points || 0) - cfg.skipPenalty),
      visited: next ? squad.visited : [...(squad.visited || []), squad.target],
    })
  })
}

/* ---------------- Final circle ---------------- */
async function finalCheckin(me, loc, phase) {
  if (phase !== 'final') return { ok: false, msg: `This is the FINAL CIRCLE. Remember ${loc.name}. It opens in Phase 3.` }
  const r = await store.transact(async (tx) => {
    const game = await tx.get('config', 'game')
    const squad = await tx.get('squads', me.sid)
    if (squad.finalRank) return { ok: true, msg: `Your squad already checked in at #${squad.finalRank}.` }
    const rank = (game.finalCount || 0) + 1
    const bonus = FINAL_BONUS[rank - 1] ?? 5
    tx.update('config', 'game', { finalCount: rank })
    tx.update('squads', squad.id, { finalRank: rank, finalAt: Date.now(), points: (squad.points || 0) + bonus })
    return { ok: true, msg: `Checked in at #${rank}! +${bonus} arrival bonus.`, rank, bonus, sqName: squad.name }
  })
  if (r.rank) await logEvent(`${r.sqName} reached the Final Circle #${r.rank} (+${r.bonus})`, 'final')
  return r
}

/* ---------------- Combat ---------------- */
export async function scanBadge(me, targetPid) {
  const game = await store.get('config', 'game')
  const cfg = cfgOf(game)
  const { phase } = phaseInfo(game)
  if (phase !== 'combat') return { ok: false, msg: 'Badges can only be scanned during the Combat phase.' }
  const now = Date.now()
  const r = await store.transact(async (tx) => {
    const attacker = await tx.get('players', me.pid)
    const target = await tx.get('players', targetPid)
    if (!attacker || !target) return { ok: false, msg: 'Unknown badge.' }
    if (target.id === attacker.id) return { ok: false, msg: "That's your own badge." }
    if ((attacker.downUntil || 0) > now) return { ok: false, msg: "You're knocked out. Get a teammate to revive you." }
    if (target.squadId === attacker.squadId) {
      if ((target.downUntil || 0) > now) {
        tx.update('players', target.id, { downUntil: 0 })
        return { ok: true, msg: `You revived ${target.name}!`, event: `${attacker.name} revived ${target.name}` }
      }
      return { ok: false, msg: `${target.name} is on your squad and not knocked.` }
    }
    if ((target.downUntil || 0) > now) return { ok: false, msg: `${target.name} is already knocked out.` }
    const lastHit = target.hitBy?.[attacker.squadId] || 0
    if (now - lastHit < 5 * 60000) return { ok: false, msg: `Your squad knocked ${target.name} recently. Find another target.` }
    const atkSquad = await tx.get('squads', attacker.squadId)
    const tgtSquad = await tx.get('squads', target.squadId)
    const steal = Math.min(cfg.stealPoints, tgtSquad.points || 0)
    tx.update('players', target.id, { downUntil: now + cfg.downSeconds * 1000, hitBy: { ...(target.hitBy || {}), [attacker.squadId]: now } })
    tx.update('players', attacker.id, { knocks: (attacker.knocks || 0) + 1 })
    tx.update('squads', atkSquad.id, { points: (atkSquad.points || 0) + steal, knocks: (atkSquad.knocks || 0) + 1 })
    tx.update('squads', tgtSquad.id, { points: (tgtSquad.points || 0) - steal })
    return { ok: true, msg: `Knocked ${target.name} (${tgtSquad.name})! +${steal} stolen.`, event: `${attacker.name} (${atkSquad.name}) knocked ${target.name} (${tgtSquad.name}) +${steal}`, kind: 'combat' }
  })
  if (r.event) await logEvent(r.event, r.kind || 'combat')
  return r
}

/* ---------------- Admin ops ---------------- */
// Jump the timeline so the chosen phase starts now; later phases keep their configured lengths.
export async function forcePhase(phase) {
  const g = cfgOf(await store.get('config', 'game'))
  const now = Date.now()
  const offset = { loot: 0, combat: g.lootMin, final: g.lootMin + g.combatMin }[phase]
  if (phase === 'ended') {
    await store.set('config', 'game', { ...g, status: 'ended' })
    await logEvent('Game over! Final standings are on the board.', 'phase')
    return
  }
  await store.set('config', 'game', { ...g, status: 'running', startedAt: now - offset * 60000 })
  await logEvent(`${PHASE_LABEL[phase]} has started!`, 'phase')
}

export async function adjustPoints(sid, delta) { await store.update('squads', sid, { points: inc(delta) }) }

export async function resetScores() {
  for (const s of await store.list('squads')) {
    await store.update('squads', s.id, { points: 0, visited: [], attempted: [], round: null, target: null, startLocationId: null, lastResult: null, finalRank: null, knocks: 0 })
  }
  for (const p of await store.list('players')) await store.update('players', p.id, { downUntil: 0, knocks: 0, hitBy: {} })
  for (const e of await store.list('events')) await store.del('events', e.id)
  const g = await store.get('config', 'game')
  await store.set('config', 'game', { ...cfgOf(g), status: 'lobby', startedAt: null, phaseOverride: null, finalCount: 0 })
}

export async function clearPlayers() {
  await resetScores()
  for (const s of await store.list('squads')) await store.del('squads', s.id)
  for (const p of await store.list('players')) await store.del('players', p.id)
}

export { union }
