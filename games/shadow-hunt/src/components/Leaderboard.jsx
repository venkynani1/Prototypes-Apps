export default function Leaderboard({ squads, highlight, compact = false, big = false }) {
  const list = [...squads].filter((s) => s.members?.length).sort((a, b) => (b.points || 0) - (a.points || 0))
  if (!list.length) return <p className="muted">No squads yet.</p>
  return (
    <ol className={`board ${big ? 'big' : ''}`}>
      {list.map((s, i) => (
        <li key={s.id} className={s.id === highlight ? 'me' : ''} style={{ '--sq': s.color }}>
          <span className="rank">{i + 1}</span>
          <span className="dot" />
          <span className="nm">{s.name}{!compact && <small> {s.members.length} players{s.finalRank ? ` · 🏁 #${s.finalRank}` : ''}{s.knocks ? ` · ⚔ ${s.knocks}` : ''}</small>}</span>
          <b>{s.points || 0}</b>
        </li>
      ))}
    </ol>
  )
}
