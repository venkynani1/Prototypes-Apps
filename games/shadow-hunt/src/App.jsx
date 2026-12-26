import { useEffect, useState } from 'react'
import { isDemo } from './lib/store.js'
import { getMe } from './lib/game.js'
import { Join, Play } from './pages/Player.jsx'
import Admin from './pages/Admin.jsx'
import Board from './pages/Board.jsx'
import PrintSheet from './pages/PrintSheet.jsx'

function useRoute() {
  const [h, setH] = useState(location.hash)
  useEffect(() => {
    const f = () => setH(location.hash)
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  return h.replace(/^#/, '') || '/'
}

function Home() {
  const me = getMe()
  return (
    <div className="page narrow">
      <div className="hero">
        <div className="logo">SHADOW<span>HUNT</span></div>
        <p className="muted">A real-world battleground across the Hexaware office.</p>
      </div>
      <div className="stack">
        <a className="btn big-cta" href={me ? '#/play' : '#/join'}>{me ? `Continue as ${me.name}` : 'Join the game'}</a>
        <a className="btn ghost" href="#/admin">Organizer</a>
        <a className="btn ghost" href="#/board">Big-screen board</a>
      </div>
      {isDemo && <p className="demo">Demo mode: data stays in this browser. Add Firebase keys for the real event.</p>}
    </div>
  )
}

export default function App() {
  const route = useRoute()
  const scan = route.match(/^\/(s|b)\/([A-Za-z0-9]+)/)
  if (scan) {
    const raw = `#/${scan[1]}/${scan[2]}`
    if (!getMe()) return <Join />
    return <Play pending={{ raw }} />
  }
  if (route.startsWith('/join')) return <Join />
  if (route.startsWith('/play')) return <Play />
  if (route.startsWith('/admin')) return <Admin />
  if (route.startsWith('/board')) return <Board />
  if (route.startsWith('/print')) return <PrintSheet />
  return <Home />
}
