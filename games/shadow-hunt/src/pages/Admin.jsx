import { useEffect, useMemo, useState } from 'react'
import { store, isDemo } from '../lib/store.js'
import { useCol, useDoc, useNow, fmtClock } from '../lib/hooks.js'
import {
  cfgOf, phaseInfo, PHASE_LABEL, sha, startGame, forcePhase, resetScores, clearPlayers, adjustPoints,
  randomCode, locCodeHash, saveChallenge, normalize,
} from '../lib/game.js'
import { SEED_CHALLENGES } from '../lib/seed.js'
import { compressImage } from '../lib/geo.js'
import { QrImage, appUrl } from '../components/Qr.jsx'
import { usePhoto } from '../components/LocationCard.jsx'
import Feed from '../components/Feed.jsx'

const TYPES = { start: 'Start point', challenge: 'Challenge spot', final: 'Final circle' }

export default function Admin() {
  const game = useDoc('config', 'game')
  const [unlocked, setUnlocked] = useState(sessionStorage.getItem('sh_admin') || '')
  if (game === undefined) return <div className="page"><p>Loading…</p></div>
  const cfg = cfgOf(game)
  if (!cfg.adminPinHash || unlocked !== cfg.adminPinHash) return <PinGate cfg={cfg} game={game} onUnlock={setUnlocked} />
  return <AdminHome cfg={cfg} />
}

function PinGate({ cfg, game, onUnlock }) {
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const firstTime = !cfg.adminPinHash
  const submit = async (e) => {
    e.preventDefault()
    if (pin.length < 4) return setErr('Use at least 4 digits.')
    const h = await sha(`admin|${pin}`)
    if (firstTime) await store.set('config', 'game', { ...cfgOf(game), adminPinHash: h })
    else if (h !== cfg.adminPinHash) return setErr('Wrong PIN.')
    sessionStorage.setItem('sh_admin', h)
    onUnlock(h)
  }
  return (
    <div className="page narrow">
      <a className="back" href="#/">← Home</a>
      <h1>Organizer</h1>
      <form className="card stack" onSubmit={submit}>
        <p>{firstTime ? 'Set an organizer PIN. Anyone with this PIN can run the game.' : 'Enter the organizer PIN.'}</p>
        <input type="password" inputMode="numeric" placeholder="PIN" value={pin} onChange={(e) => setPin(e.target.value)} autoFocus />
        {err && <p className="warn">{err}</p>}
        <button>{firstTime ? 'Set PIN' : 'Unlock'}</button>
      </form>
    </div>
  )
}

function AdminHome({ cfg }) {
  const [tab, setTab] = useState(sessionStorage.getItem('sh_admin_tab') || 'game')
  useEffect(() => sessionStorage.setItem('sh_admin_tab', tab), [tab])
  const locations = useCol('locations') || []
  const challenges = useCol('challenges') || []
  const squads = useCol('squads') || []
  const players = useCol('players') || []
  return (
    <div className="page">
      <div className="row between">
        <h1>Organizer</h1>
        <a className="ghost btn small" href="#/">Home</a>
      </div>
      {isDemo && <p className="demo">Demo mode: data is saved only in this browser. Add Firebase keys to play with real phones.</p>}
      <nav className="tabs">
        {[['game', 'Game'], ['locations', `Locations (${locations.length})`], ['challenges', `Challenges (${challenges.length})`], ['squads', `Squads (${squads.length})`]]
          .map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </nav>
      {tab === 'game' && <GameTab cfg={cfg} locations={locations} challenges={challenges} squads={squads} players={players} />}
      {tab === 'locations' && <LocationsTab locations={locations} challenges={challenges} />}
      {tab === 'challenges' && <ChallengesTab challenges={challenges} locations={locations} />}
      {tab === 'squads' && <SquadsTab squads={squads} locations={locations} />}
    </div>
  )
}

/* ---------------- Game control ---------------- */
function GameTab({ cfg, locations, challenges, squads, players }) {
  const now = useNow()
  const { phase, endsAt } = phaseInfo(cfg, now)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [form, setForm] = useState(cfg)
  useEffect(() => setForm(cfg), [cfg.durationMin, cfg.lootMin, cfg.combatMin, cfg.squadSize, cfg.challengesPerScan, cfg.visitPoints, cfg.skipPenalty, cfg.stealPoints, cfg.downSeconds]) // eslint-disable-line

  const run = (label, fn, confirmText) => async () => {
    if (confirmText && !confirm(confirmText)) return
    setBusy(label); setMsg('')
    try { await fn(); setMsg(`${label}: done`) } catch (e) { setMsg(e.message) }
    setBusy('')
  }
  const starts = locations.filter((l) => l.type === 'start').length
  const spots = locations.filter((l) => l.type === 'challenge').length
  const final = locations.find((l) => l.type === 'final')
  const finalMin = cfg.durationMin - cfg.lootMin - cfg.combatMin
  const checks = [
    [starts + spots > 0, `${starts} start points, ${spots} challenge spots`],
    [!!final, final ? `Final circle: ${final.name}` : 'No final-circle location yet'],
    [challenges.length >= 10, `${challenges.length} challenges in the bank`],
    [squads.length > 0, `${squads.length} squads, ${players.length} players joined`],
    [finalMin > 0, `Timeline: ${cfg.lootMin} min loot, ${cfg.combatMin} min combat, ${finalMin} min final`],
  ]
  const num = (k, label, min = 0) => (
    <label className="field"><span>{label}</span>
      <input type="number" min={min} value={form[k]} onChange={(e) => setForm({ ...form, [k]: Number(e.target.value) })} />
    </label>
  )

  return (
    <div className="stack">
      <div className="card">
        <div className="eyebrow">Status</div>
        <h2>{PHASE_LABEL[phase]}</h2>
        {endsAt && phase !== 'ended' && <p className="big mono">{fmtClock(endsAt - now)} left in phase</p>}
        <div className="btnrow">
          {phase === 'lobby' && <button disabled={!!busy} onClick={run('Start', startGame, `Start the game for ${squads.length} squads now?`)}>▶ Start game</button>}
          {phase === 'loot' && <button disabled={!!busy} onClick={run('Combat', () => forcePhase('combat'), 'Skip to the Combat phase now?')}>⚔ Start combat now</button>}
          {(phase === 'loot' || phase === 'combat') && <button disabled={!!busy} onClick={run('Final', () => forcePhase('final'), 'Open the Final Circle now?')}>🏁 Open final circle</button>}
          {phase !== 'lobby' && phase !== 'ended' && <button className="danger" disabled={!!busy} onClick={run('End', () => forcePhase('ended'), 'End the game now?')}>■ End game</button>}
        </div>
        {msg && <p className="note">{msg}</p>}
      </div>

      <div className="card">
        <div className="eyebrow">Ready check</div>
        <ul className="checks">{checks.map(([ok, t], i) => <li key={i} className={ok ? 'ok' : 'bad'}>{ok ? '✓' : '!'} {t}</li>)}</ul>
      </div>

      <div className="card center">
        <div className="eyebrow">Players join here</div>
        <QrImage text={appUrl('/join')} size={200} />
        <p className="mono small">{appUrl('/join')}</p>
        <div className="btnrow center">
          <a className="btn ghost small" href="#/board" target="_blank" rel="noreferrer">Open big-screen board</a>
          <a className="btn ghost small" href="#/print" target="_blank" rel="noreferrer">Print QR sheet</a>
        </div>
      </div>

      <form className="card" onSubmit={async (e) => { e.preventDefault(); await store.set('config', 'game', { ...cfg, ...pick(form) }); setMsg('Settings saved') }}>
        <div className="eyebrow">Settings</div>
        <div className="grid2">
          {num('durationMin', 'Total game (min)', 10)}
          {num('lootMin', 'Loot phase (min)', 1)}
          {num('combatMin', 'Combat phase (min)', 0)}
          {num('squadSize', 'Max per squad', 1)}
          {num('challengesPerScan', 'Challenges per QR', 1)}
          {num('visitPoints', 'Points for reaching a spot')}
          {num('skipPenalty', 'Skip-location penalty')}
          {num('stealPoints', 'Points stolen per knock')}
          {num('downSeconds', 'Knocked-out time (sec)', 10)}
        </div>
        <button>Save settings</button>
      </form>

      <div className="card">
        <div className="eyebrow">Live feed</div>
        <Feed limit={15} />
      </div>

      <div className="card">
        <div className="eyebrow">Reset</div>
        <div className="btnrow">
          <button className="ghost" onClick={run('Reset scores', resetScores, 'Reset all points and progress? Squads stay.')}>Reset scores (keep squads)</button>
          <button className="danger" onClick={run('Clear players', clearPlayers, 'Delete ALL squads and players?')}>Delete all squads & players</button>
        </div>
      </div>
    </div>
  )
}
const SETTINGS = ['durationMin', 'lootMin', 'combatMin', 'squadSize', 'challengesPerScan', 'visitPoints', 'skipPenalty', 'stealPoints', 'downSeconds']
const pick = (f) => Object.fromEntries(SETTINGS.map((k) => [k, Number(f[k])]))

/* ---------------- Locations ---------------- */
function LocationsTab({ locations, challenges }) {
  const [editing, setEditing] = useState(null) // null | 'new' | loc
  const [showQr, setShowQr] = useState(null)
  if (editing) return <LocationForm loc={editing === 'new' ? null : editing} onDone={() => setEditing(null)} hasFinal={locations.some((l) => l.type === 'final' && l.id !== editing?.id)} />
  const sorted = [...locations].sort((a, b) => (a.type === b.type ? (a.createdAt || 0) - (b.createdAt || 0) : ['start', 'challenge', 'final'].indexOf(a.type) - ['start', 'challenge', 'final'].indexOf(b.type)))
  return (
    <div className="stack">
      <button className="big-cta" onClick={() => setEditing('new')}>＋ Add location here</button>
      <p className="muted small">Walk to the spot, tap the button, take a photo and save. GPS is captured automatically. Then print the QR sheet and stick each QR at its spot.</p>
      {sorted.map((l) => (
        <div key={l.id} className="card row between wrap">
          <div>
            <span className={`tag ${l.type}`}>{TYPES[l.type]}</span>
            <h3>{l.name}</h3>
            <p className="muted small">
              {[l.floor, l.building].filter(Boolean).join(' · ') || 'No floor set'} ·{' '}
              {l.lat != null ? `GPS ±${Math.round(l.acc || 0)} m` : 'no GPS'} · {challenges.filter((c) => c.locationId === l.id).length} own challenges
            </p>
          </div>
          <div className="btnrow">
            <button className="ghost small" onClick={() => setShowQr(l)}>QR</button>
            <button className="ghost small" onClick={() => setEditing(l)}>Edit</button>
          </div>
        </div>
      ))}
      {!locations.length && <p className="muted">No locations yet.</p>}
      {showQr && <LocQrModal loc={showQr} onClose={() => setShowQr(null)} />}
    </div>
  )
}

export function useSecret(locId) {
  const s = useDoc('secrets', locId)
  return s?.code
}

function LocQrModal({ loc, onClose }) {
  const code = useSecret(loc.id)
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet center" onClick={(e) => e.stopPropagation()}>
        <h3>{loc.name}</h3>
        {code ? <QrImage text={appUrl(`/s/${code}`)} size={240} /> : <p>Loading…</p>}
        <p className="mono big">{code}</p>
        <button className="ghost" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}

function LocationForm({ loc, onDone, hasFinal }) {
  const [f, setF] = useState({ name: '', type: 'challenge', floor: '', building: '', hint: '', ...(loc || {}) })
  const oldPhoto = usePhoto(loc?.id)
  const [photo, setPhoto] = useState(null)
  const [gps, setGps] = useState(loc?.lat != null ? { lat: loc.lat, lng: loc.lng, acc: loc.acc } : null)
  const [live, setLive] = useState(null)
  const [watching, setWatching] = useState(!loc)
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)

  // Capture GPS: watch for ~20 s and keep the most accurate reading
  useEffect(() => {
    if (!watching) return
    if (!navigator.geolocation) { setErr('This browser has no GPS access.'); setWatching(false); return }
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const r = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }
        setLive(r)
        setGps((g) => (!g || r.acc <= g.acc ? r : g))
      },
      (e) => setErr(`GPS: ${e.message}. You can still save without GPS.`),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 },
    )
    const stop = setTimeout(() => setWatching(false), 20000)
    return () => { navigator.geolocation.clearWatch(id); clearTimeout(stop) }
  }, [watching])

  const save = async (e) => {
    e.preventDefault()
    if (!f.name.trim()) return setErr('Give the location a name.')
    if (f.type === 'final' && hasFinal) return setErr('There is already a final-circle location. Change that one first.')
    setSaving(true)
    try {
      const id = loc?.id || `loc_${Date.now().toString(36)}`
      let code = loc ? (await store.get('secrets', id))?.code : null
      if (!code) code = randomCode(6)
      await store.set('secrets', id, { code })
      await store.set('locations', id, {
        name: f.name.trim(), type: f.type, floor: f.floor.trim(), building: f.building.trim(), hint: f.hint.trim(),
        lat: gps?.lat ?? null, lng: gps?.lng ?? null, acc: gps?.acc ?? null, codeHash: await locCodeHash(code),
        active: true, createdAt: loc?.createdAt || Date.now(),
      })
      if (photo) await store.set('photos', id, { data: photo })
      onDone()
    } catch (x) { setErr(x.message); setSaving(false) }
  }
  const remove = async () => {
    if (!confirm(`Delete ${loc.name}? Its printed QR will stop working.`)) return
    await Promise.all(['locations', 'secrets', 'photos'].map((c) => store.del(c, loc.id).catch(() => {})))
    onDone()
  }

  return (
    <form className="stack" onSubmit={save}>
      <div className="row between"><h2>{loc ? 'Edit location' : 'New location'}</h2><button type="button" className="ghost" onClick={onDone}>Cancel</button></div>
      <div className="card stack">
        <label className="field"><span>Name participants will see *</span>
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Cafeteria – juice counter" /></label>
        <label className="field"><span>Type</span>
          <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
        <div className="grid2">
          <label className="field"><span>Floor</span><input value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value })} placeholder="Ground floor" /></label>
          <label className="field"><span>Building / block</span><input value={f.building} onChange={(e) => setF({ ...f, building: e.target.value })} placeholder="Tower A" /></label>
        </div>
        <label className="field"><span>Directions / hint for newcomers</span>
          <textarea rows={3} value={f.hint} onChange={(e) => setF({ ...f, hint: e.target.value })} placeholder="Take the lift to 2nd floor, turn left after the training rooms. QR is under the notice board." /></label>
      </div>

      <div className="card stack">
        <div className="eyebrow">Photo of the spot</div>
        {(photo || oldPhoto) && <img className="locphoto" src={photo || oldPhoto} alt="" />}
        <label className="btn ghost">
          📷 {photo || oldPhoto ? 'Retake photo' : 'Take photo'}
          <input hidden type="file" accept="image/*" capture="environment" onChange={async (e) => { const file = e.target.files?.[0]; if (file) setPhoto(await compressImage(file)) }} />
        </label>
      </div>

      <div className="card stack">
        <div className="eyebrow">GPS position</div>
        {gps ? <p>Saved reading: ±{Math.round(gps.acc)} m <span className="muted small">({gps.lat.toFixed(6)}, {gps.lng.toFixed(6)})</span></p> : <p className="muted">No reading yet.</p>}
        {watching && <p className="note">Capturing… {live ? `current ±${Math.round(live.acc)} m` : 'waiting for GPS'}. Stand still near the QR spot.</p>}
        {!watching && <button type="button" className="ghost" onClick={() => { setGps(null); setWatching(true) }}>📡 Recapture GPS here</button>}
        <p className="muted small">Indoors GPS is rough (10–50 m). It still helps newcomers find the right block; the photo and hint do the rest.</p>
      </div>

      {err && <p className="warn">{err}</p>}
      <button disabled={saving}>{saving ? 'Saving…' : 'Save location'}</button>
      {loc && <button type="button" className="danger" onClick={remove}>Delete location</button>}
    </form>
  )
}

/* ---------------- Challenges ---------------- */
const blankCh = { q: '', cat: 'General', type: 'mcq', options: ['', '', '', ''], answer: '0', points: 10, locationId: '' }

function ChallengesTab({ challenges, locations }) {
  const [form, setForm] = useState(null)
  const [bulk, setBulk] = useState(false)
  const [filter, setFilter] = useState('all')
  const [msg, setMsg] = useState('')
  const locName = (id) => locations.find((l) => l.id === id)?.name
  const list = useMemo(() => challenges.filter((c) => filter === 'all' || (filter === 'any' ? !c.locationId : c.locationId === filter)), [challenges, filter])

  const loadSeed = async () => {
    setMsg('Loading…')
    for (const c of SEED_CHALLENGES) await saveChallenge(null, { ...c, answer: String(c.answer), locationId: null })
    setMsg(`Added ${SEED_CHALLENGES.length} starter challenges.`)
  }
  const edit = async (c) => {
    const key = await store.get('answerKeys', c.id)
    setForm({ ...blankCh, ...c, options: [...(c.options || []), '', '', '', ''].slice(0, 4), answer: key?.answer ?? (c.type === 'mcq' ? '0' : ''), locationId: c.locationId || '' })
  }

  if (form) return <ChallengeForm init={form} locations={locations} onDone={() => setForm(null)} />
  if (bulk) return <BulkImport locations={locations} onDone={() => setBulk(false)} />
  return (
    <div className="stack">
      <div className="btnrow">
        <button onClick={() => setForm(blankCh)}>＋ Add challenge</button>
        <button className="ghost" onClick={() => setBulk(true)}>Bulk paste</button>
        <button className="ghost" onClick={loadSeed}>Load {SEED_CHALLENGES.length} starter challenges</button>
      </div>
      {msg && <p className="note">{msg}</p>}
      <p className="muted small">Challenges tied to a location are served first at that QR; "any location" challenges fill the rest. Each squad never gets the same challenge twice, so one QR serves every squad.</p>
      <select value={filter} onChange={(e) => setFilter(e.target.value)}>
        <option value="all">All challenges</option>
        <option value="any">Any location (common bank)</option>
        {locations.filter((l) => l.type !== 'final').map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      {list.map((c) => (
        <div key={c.id} className={`card ${c.active === false ? 'dim' : ''}`}>
          <div className="row between">
            <span className="tag">{c.cat} · {c.points} pts · {c.locationId ? locName(c.locationId) || 'deleted location' : 'any location'}</span>
            <div className="btnrow">
              <button className="ghost small" onClick={() => edit(c)}>Edit</button>
              <button className="ghost small" onClick={() => store.update('challenges', c.id, { active: c.active === false })}>{c.active === false ? 'Enable' : 'Disable'}</button>
              <button className="ghost small" onClick={() => confirm('Delete this challenge?') && store.del('challenges', c.id)}>✕</button>
            </div>
          </div>
          <p className="q">{c.q}</p>
          {c.type === 'mcq' && <p className="muted small">{c.options.join(' · ')}</p>}
        </div>
      ))}
    </div>
  )
}

function ChallengeForm({ init, locations, onDone }) {
  const [f, setF] = useState(init)
  const [err, setErr] = useState('')
  const save = async (e) => {
    e.preventDefault()
    try {
      if (f.type === 'mcq' && f.options.filter((o) => o.trim()).length < 2) throw new Error('Add at least 2 options.')
      if (f.type === 'mcq' && !f.options[Number(f.answer)]?.trim()) throw new Error('The correct option is empty.')
      await saveChallenge(f.id, f)
      onDone()
    } catch (x) { setErr(x.message) }
  }
  return (
    <form className="stack" onSubmit={save}>
      <div className="row between"><h2>{f.id ? 'Edit' : 'New'} challenge</h2><button type="button" className="ghost" onClick={onDone}>Cancel</button></div>
      <div className="card stack">
        <label className="field"><span>Question</span><textarea rows={4} value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></label>
        <div className="grid2">
          <label className="field"><span>Type</span>
            <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value, answer: e.target.value === 'mcq' ? '0' : '' })}>
              <option value="mcq">Multiple choice</option><option value="text">Type the answer</option>
            </select></label>
          <label className="field"><span>Points</span><input type="number" value={f.points} onChange={(e) => setF({ ...f, points: e.target.value })} /></label>
          <label className="field"><span>Category</span><input value={f.cat} onChange={(e) => setF({ ...f, cat: e.target.value })} /></label>
          <label className="field"><span>Location</span>
            <select value={f.locationId} onChange={(e) => setF({ ...f, locationId: e.target.value })}>
              <option value="">Any location</option>
              {locations.filter((l) => l.type !== 'final').map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select></label>
        </div>
        {f.type === 'mcq' ? (
          <div className="stack">
            {f.options.map((o, i) => (
              <label key={i} className="row opt">
                <input type="radio" name="ans" checked={String(f.answer) === String(i)} onChange={() => setF({ ...f, answer: String(i) })} />
                <input value={o} placeholder={`Option ${i + 1}`} onChange={(e) => { const options = [...f.options]; options[i] = e.target.value; setF({ ...f, options }) }} />
              </label>
            ))}
            <p className="muted small">Tick the correct option.</p>
          </div>
        ) : (
          <label className="field"><span>Accepted answers (separate with |)</span>
            <input value={f.answer} onChange={(e) => setF({ ...f, answer: e.target.value })} placeholder="footsteps|footprints" /></label>
        )}
      </div>
      {err && <p className="warn">{err}</p>}
      <button>Save challenge</button>
    </form>
  )
}

function BulkImport({ locations, onDone }) {
  const [text, setText] = useState('')
  const [msg, setMsg] = useState('')
  const run = async () => {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
    let ok = 0; const bad = []
    for (const [n, line] of lines.entries()) {
      const [q, opts = '', ans = '', pts = '10', locN = ''] = line.split('|').map((s) => s.trim())
      const options = opts ? opts.split(';').map((s) => s.trim()).filter(Boolean) : []
      const loc = locN ? locations.find((l) => normalize(l.name) === normalize(locN)) : null
      try {
        let answer = ans.replace(/\s*\/\s*/g, '|')
        if (options.length) {
          const idx = /^\d+$/.test(ans) ? Number(ans) - 1 : options.findIndex((o) => normalize(o) === normalize(ans))
          if (idx < 0 || idx >= options.length) throw new Error('answer not in options')
          answer = String(idx)
        }
        await saveChallenge(null, { q, cat: 'Imported', type: options.length ? 'mcq' : 'text', options, answer, points: Number(pts) || 10, locationId: loc?.id || null })
        ok++
      } catch (e) { bad.push(`line ${n + 1}: ${e.message}`) }
    }
    setMsg(`Added ${ok}. ${bad.length ? 'Skipped ' + bad.join('; ') : ''}`)
    if (!bad.length) setText('')
  }
  return (
    <div className="stack">
      <div className="row between"><h2>Bulk paste</h2><button className="ghost" onClick={onDone}>Back</button></div>
      <div className="card stack">
        <p className="small">One challenge per line:<br /><code>question | option1; option2; option3 | answer | points | location name</code></p>
        <p className="muted small">Leave options empty for a typed answer; separate several accepted answers with / (e.g. footsteps/footprints). Answer can be the option text or its number (1, 2…). Location is optional.</p>
        <p className="muted small mono">Capital of India? | Mumbai; Delhi; Chennai | Delhi | 10<br />2 + 2 * 2 = ? | | 6 | 15 | Cafeteria</p>
        <textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} />
        <button onClick={run}>Import</button>
        {msg && <p className="note">{msg}</p>}
      </div>
    </div>
  )
}

/* ---------------- Squads ---------------- */
function SquadsTab({ squads, locations }) {
  const locName = (id) => locations.find((l) => l.id === id)?.name || '—'
  const removeMember = async (s, m) => {
    if (!confirm(`Remove ${m.name} from ${s.name}?`)) return
    await store.update('squads', s.id, { members: s.members.filter((x) => x.id !== m.id) })
    await store.del('players', m.id)
  }
  return (
    <div className="stack">
      {[...squads].sort((a, b) => (b.points || 0) - (a.points || 0)).map((s) => (
        <div key={s.id} className="card" style={{ borderLeft: `6px solid ${s.color}` }}>
          <div className="row between wrap">
            <div><h3>{s.name} <span className="mono muted small">#{s.code}</span></h3>
              <p className="muted small">Target: {locName(s.target)} · Cleared {s.visited?.length || 0}{s.finalRank ? ` · Final #${s.finalRank}` : ''}</p></div>
            <div className="row"><button className="ghost small" onClick={() => adjustPoints(s.id, -5)}>−5</button>
              <b className="big">{s.points || 0}</b>
              <button className="ghost small" onClick={() => adjustPoints(s.id, 5)}>+5</button></div>
          </div>
          <div className="chips">{s.members.map((m) => <button key={m.id} className="chip" onClick={() => removeMember(s, m)}>{m.name} ✕</button>)}</div>
          <button className="ghost small" onClick={() => confirm(`Delete squad ${s.name}?`) && Promise.all([store.del('squads', s.id), ...s.members.map((m) => store.del('players', m.id))])}>Delete squad</button>
        </div>
      ))}
      {!squads.length && <p className="muted">No squads yet. Show the join QR from the Game tab.</p>}
    </div>
  )
}
