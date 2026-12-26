import { useCallback, useEffect, useRef, useState } from 'react'
import { useCol, useDoc, useNow, usePosition, fmtClock } from '../lib/hooks.js'
import {
  getMe, setMe, createSquad, joinSquad, leaveSquad, phaseInfo, PHASE_LABEL, cfgOf, scanLocation, scanBadge,
  submitAnswer, skipTarget,
} from '../lib/game.js'
import LocationCard from '../components/LocationCard.jsx'
import { QrImage, QrScanner, parseQr, appUrl } from '../components/Qr.jsx'
import Leaderboard from '../components/Leaderboard.jsx'

/* ---------------- Join ---------------- */
export function Join() {
  const game = useDoc('config', 'game')
  const [mode, setMode] = useState('create')
  const [name, setName] = useState('')
  const [squad, setSquad] = useState('')
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (getMe()) location.hash = '#/play' }, [])
  const cfg = cfgOf(game)

  const submit = async (e) => {
    e.preventDefault(); setErr('')
    if (!name.trim()) return setErr('Enter your name.')
    setBusy(true)
    try {
      if (mode === 'create') { if (!squad.trim()) throw new Error('Enter a squad name.'); await createSquad(name, squad) }
      else { if (code.trim().length < 4) throw new Error('Enter the 4-letter squad code.'); await joinSquad(name, code) }
      location.hash = '#/play'
    } catch (x) { setErr(x.message); setBusy(false) }
  }
  return (
    <div className="page narrow">
      <div className="hero">
        <div className="logo">SHADOW<span>HUNT</span></div>
        <p className="muted">Hexaware office battleground · squads of {cfg.squadSize}</p>
      </div>
      <form className="card stack" onSubmit={submit}>
        <label className="field"><span>Your name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Priya" autoComplete="name" /></label>
        <div className="seg">
          <button type="button" className={mode === 'create' ? 'on' : ''} onClick={() => setMode('create')}>Create squad</button>
          <button type="button" className={mode === 'join' ? 'on' : ''} onClick={() => setMode('join')}>Join squad</button>
        </div>
        {mode === 'create'
          ? <label className="field"><span>Squad name</span><input value={squad} onChange={(e) => setSquad(e.target.value)} placeholder="e.g. Code Commandos" /></label>
          : <label className="field"><span>Squad code (ask your squad leader)</span><input className="mono" value={code} maxLength={4} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD" autoCapitalize="characters" /></label>}
        {err && <p className="warn">{err}</p>}
        <button disabled={busy}>{busy ? 'Joining…' : mode === 'create' ? 'Create & enter lobby' : 'Join squad'}</button>
      </form>
    </div>
  )
}

/* ---------------- Play ---------------- */
export function Play({ pending }) {
  const me = getMe()
  useEffect(() => { if (!me) location.hash = '#/join' }, [me])
  if (!me) return null
  return <PlayInner me={me} pending={pending} />
}

function PlayInner({ me, pending }) {
  const now = useNow()
  const game = useDoc('config', 'game')
  const player = useDoc('players', me.pid)
  const squad = useDoc('squads', me.sid)
  const locations = useCol('locations') || []
  const challenges = useCol('challenges') || []
  const { phase, endsAt } = phaseInfo(game, now)
  const [scanning, setScanning] = useState(false)
  const [result, setResult] = useState(null)
  const handled = useRef(null)
  const ctxRef = useRef({})
  ctxRef.current = { locations, challenges }
  const { pos } = usePosition(phase === 'loot' || phase === 'final' || phase === 'lobby')

  const handleCode = useCallback(async (raw) => {
    setScanning(false)
    const p = parseQr(raw)
    let r
    try {
      if (p.kind === 'loc') r = await scanLocation(me, p.value, ctxRef.current)
      else if (p.kind === 'badge') r = await scanBadge(me, p.value)
      else r = { ok: false, msg: "That QR isn't part of Shadow Hunt." }
    } catch (e) { r = { ok: false, msg: e.message } }
    setResult(r)
  }, [me])

  // QR opened with the phone's own camera: #/s/CODE or #/b/PLAYER
  useEffect(() => {
    if (!pending || game === undefined || handled.current === pending.raw) return
    handled.current = pending.raw
    handleCode(pending.raw).then(() => history.replaceState(null, '', '#/play'))
  }, [pending, game, handleCode])

  if (player === null && squad !== undefined) {
    return (
      <div className="page narrow"><div className="card stack">
        <p>You're no longer in a squad (the organizer may have reset the game).</p>
        <button onClick={() => { setMe(null); location.hash = '#/join' }}>Join again</button>
      </div></div>
    )
  }
  if (!squad || !game && game !== null) return <div className="page"><p>Loading…</p></div>

  const target = locations.find((l) => l.id === squad.target)
  const finalLoc = locations.find((l) => l.type === 'final')
  const down = (player?.downUntil || 0) > now

  return (
    <div className="page play">
      <header className="hud" style={{ '--sq': squad.color }}>
        <div>
          <div className="sqname">{squad.name}</div>
          <div className="muted small">{me.name} · {PHASE_LABEL[phase]}</div>
        </div>
        <div className="right">
          <div className="pts">{squad.points || 0}<small> pts</small></div>
          <div className="muted small">{endsAt && phase !== 'ended' ? fmtClock(endsAt - now) : ''}</div>
        </div>
      </header>

      {phase === 'lobby' && <Lobby squad={squad} me={me} cfg={cfgOf(game)} />}

      {phase === 'loot' && (
        squad.round ? <Round squad={squad} me={me} challenges={challenges} locations={locations} /> : (
          <>
            {squad.lastResult && now - squad.lastResult.at < 60000 && (
              <div className="banner good">Cleared {squad.lastResult.locName}: {squad.lastResult.correct}/{squad.lastResult.total} correct, +{squad.lastResult.earned} pts</div>
            )}
            {target ? (
              <>
                <LocationCard loc={target} pos={pos} accent={squad.color}
                  label={!(squad.visited || []).length && squad.target === squad.startLocationId ? '🔒 Your secret start location' : '🎯 Next target'} />
                <button className="big-cta" onClick={() => setScanning(true)}>📷 Scan the QR here</button>
                <SkipButton me={me} cfg={cfgOf(game)} />
              </>
            ) : (
              <div className="card center"><h2>All spots cleared! 🎉</h2><p>Stay alert. Combat starts in {fmtClock(endsAt - now)}.</p></div>
            )}
          </>
        )
      )}

      {phase === 'combat' && <Combat me={me} player={player} squad={squad} down={down} now={now} onScan={() => setScanning(true)} />}

      {phase === 'final' && (
        squad.finalRank ? (
          <div className="card center"><h2>Checked in #{squad.finalRank} 🏁</h2><p>Wait at the final circle for the results.</p></div>
        ) : (
          <>
            <div className="banner">Combat is over. Everyone meet at the FINAL CIRCLE. Arrival order earns bonus points!</div>
            <LocationCard loc={finalLoc} pos={pos} label="🏁 Final circle" accent="#fcc419" />
            <button className="big-cta" onClick={() => setScanning(true)}>📷 Scan the final QR</button>
          </>
        )
      )}

      {phase === 'ended' && (
        <div className="stack"><h2 className="center">Game over</h2><LiveLeaderboard highlight={squad.id} /></div>
      )}

      {phase !== 'ended' && phase !== 'lobby' && (
        <LeaderboardToggle highlight={squad.id} />
      )}

      {scanning && <QrScanner onResult={handleCode} onClose={() => setScanning(false)} title={phase === 'combat' ? 'Scan a badge' : 'Scan location QR'} />}
      {result && (
        <div className="overlay" onClick={() => setResult(null)}>
          <div className={`sheet center result ${result.ok ? 'good' : 'bad'}`}>
            <div className="bigicon">{result.ok ? '✅' : '⚠️'}</div>
            <p className="big">{result.msg}</p>
            <button onClick={() => setResult(null)}>OK</button>
          </div>
        </div>
      )}
    </div>
  )
}

function Lobby({ squad, me, cfg }) {
  return (
    <div className="stack">
      <div className="card center">
        <div className="eyebrow">Squad code</div>
        <div className="code">{squad.code}</div>
        <p className="muted">Teammates join with this code ({squad.members.length}/{cfg.squadSize}).</p>
        <div className="chips center">{squad.members.map((m) => <span key={m.id} className="chip">{m.name}{m.id === me.pid ? ' (you)' : ''}</span>)}</div>
      </div>
      <div className="card">
        <h3>How it works</h3>
        <ol className="rules">
          <li><b>Loot & solve:</b> your squad gets a secret start spot (photo + directions). Find the QR there, scan it, solve the challenges together. Then the next spot is revealed.</li>
          <li><b>Combat:</b> everyone shows their badge QR. Scan a rival's badge to knock them out and steal points. A teammate scanning your badge revives you.</li>
          <li><b>Final circle:</b> all squads race to one place. Earlier arrival = bigger bonus.</li>
        </ol>
        <p className="muted small">Walk, don't run. No grabbing phones. Badges stay visible during combat.</p>
      </div>
      <p className="center muted">Waiting for the organizer to start…</p>
      <button className="ghost small" onClick={async () => { if (confirm('Leave your squad?')) { await leaveSquad(me); location.hash = '#/join' } }}>Leave squad</button>
    </div>
  )
}

function SkipButton({ me, cfg }) {
  return (
    <button className="ghost small" onClick={async () => {
      if (confirm(`Can't find it? Skip to a different spot for −${cfg.skipPenalty} pts.`)) await skipTarget(me)
    }}>Can't find it? Skip (−{cfg.skipPenalty})</button>
  )
}

function Round({ squad, me, challenges, locations }) {
  const round = squad.round
  return (
    <div className="stack">
      <div className="banner">📍 {round.locName}: solve together, anyone can answer</div>
      {round.items.map((cid, i) => {
        const ch = challenges.find((c) => c.id === cid)
        const ans = round.answers[cid]
        if (!ch) return <div key={cid} className="card">Loading challenge…</div>
        return <ChallengeCard key={cid} n={i + 1} ch={ch} ans={ans} me={me} locations={locations} />
      })}
    </div>
  )
}

function ChallengeCard({ n, ch, ans, me, locations }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [flash, setFlash] = useState(null)
  const send = async (value) => {
    if (busy || ans) return
    setBusy(true)
    const r = await submitAnswer(me, ch, value, { locations })
    setFlash(r.ok ? (r.correct ? `Correct! +${r.pts}` : 'Wrong answer') : r.msg)
    setBusy(false)
  }
  return (
    <div className={`card challenge ${ans ? (ans.correct ? 'right' : 'wrong') : ''}`}>
      <div className="row between"><span className="tag">#{n} · {ch.cat}</span><span className="tag">{ch.points} pts</span></div>
      <pre className="q">{ch.q}</pre>
      {ans ? (
        <p className="big">{ans.correct ? `✅ Correct, +${ans.pts}` : '❌ Wrong'} <span className="muted small">by {ans.by}</span></p>
      ) : ch.type === 'mcq' ? (
        <div className="opts">{ch.options.map((o, i) => <button key={i} disabled={busy} onClick={() => send(o)}>{o}</button>)}</div>
      ) : (
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send(text) }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Your answer" disabled={busy} />
          <button disabled={busy}>Submit</button>
        </form>
      )}
      {flash && !ans && <p className="note">{flash}</p>}
      <p className="muted small">One shot per question. Agree as a squad before answering.</p>
    </div>
  )
}

function Combat({ me, player, squad, down, now, onScan }) {
  return (
    <div className="stack">
      {down ? (
        <div className="card center knocked">
          <h2>💀 KNOCKED OUT</h2>
          <p className="big mono">{fmtClock(player.downUntil - now)}</p>
          <p>Show this badge to a teammate. Their scan revives you instantly.</p>
        </div>
      ) : (
        <div className="banner danger">⚔ COMBAT: scan rival badges to knock them out and steal points. Keep your own badge visible.</div>
      )}
      <div className="card center badge" style={{ borderColor: squad.color }}>
        <div className="eyebrow">My badge · {squad.name}</div>
        <QrImage text={appUrl(`/b/${me.pid}`)} size={230} />
        <div className="big">{me.name}</div>
        <p className="muted small">Knocks: {player?.knocks || 0} · Squad knocks: {squad.knocks || 0}</p>
      </div>
      {!down && <button className="big-cta" onClick={onScan}>🎯 Scan a rival / revive a teammate</button>}
    </div>
  )
}

// Players only subscribe to every squad while the leaderboard is open
function LiveLeaderboard({ highlight, compact }) {
  const squads = useCol('squads') || []
  return <Leaderboard squads={squads} highlight={highlight} compact={compact} />
}

function LeaderboardToggle({ highlight }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="card" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Leaderboard</summary>
      {open && <LiveLeaderboard highlight={highlight} compact />}
    </details>
  )
}
