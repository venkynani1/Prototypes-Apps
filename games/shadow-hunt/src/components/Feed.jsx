import { useRecent } from '../lib/hooks.js'

const ICON = { join: '👋', loot: '📦', combat: '⚔️', final: '🏁', phase: '📣', info: '•' }

export default function Feed({ limit = 10, big = false }) {
  const events = useRecent('events', 'at', limit) || []
  const list = [...events].sort((a, b) => b.at - a.at)
  if (!list.length) return <p className="muted small">Nothing yet.</p>
  return (
    <ul className={`feed ${big ? 'big' : ''}`}>
      {list.map((e) => (
        <li key={e.id} className={e.kind}>
          <span>{ICON[e.kind] || '•'}</span> {e.text}
          <time>{new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
        </li>
      ))}
    </ul>
  )
}
