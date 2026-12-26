import { useCol, useDoc, useNow, fmtClock } from '../lib/hooks.js'
import { phaseInfo, PHASE_LABEL } from '../lib/game.js'
import Leaderboard from '../components/Leaderboard.jsx'
import Feed from '../components/Feed.jsx'
import { QrImage, appUrl } from '../components/Qr.jsx'

// Big-screen view for a projector / TV
export default function Board() {
  const now = useNow()
  const game = useDoc('config', 'game')
  const squads = useCol('squads') || []
  const players = useCol('players') || []
  const { phase, endsAt } = phaseInfo(game, now)
  return (
    <div className="boardpage">
      <header>
        <div className="logo">SHADOW<span>HUNT</span></div>
        <div className="phase">{PHASE_LABEL[phase]}</div>
        <div className="clock mono">{endsAt && phase !== 'ended' ? fmtClock(endsAt - now) : ''}</div>
      </header>
      <main>
        <section>
          <h2>Leaderboard</h2>
          <Leaderboard squads={squads} big />
        </section>
        <aside>
          {phase === 'lobby' ? (
            <div className="center">
              <h2>Scan to join</h2>
              <QrImage text={appUrl('/join')} size={300} />
              <p className="big">{players.length} players · {squads.length} squads</p>
            </div>
          ) : (
            <>
              <h2>Live feed</h2>
              <Feed limit={14} big />
            </>
          )}
        </aside>
      </main>
    </div>
  )
}
