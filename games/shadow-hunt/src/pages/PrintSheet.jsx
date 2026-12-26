import { useEffect, useState } from 'react'
import { store } from '../lib/store.js'
import { useCol, useDoc } from '../lib/hooks.js'
import { cfgOf } from '../lib/game.js'
import { QrImage, appUrl } from '../components/Qr.jsx'

const LABEL = { start: 'START POINT', challenge: 'CHECKPOINT', final: 'FINAL CIRCLE' }

// One QR per A5-ish card; print and stick each at its location
export default function PrintSheet() {
  const game = useDoc('config', 'game')
  const locations = useCol('locations') || []
  const [codes, setCodes] = useState({})
  const unlocked = cfgOf(game).adminPinHash && sessionStorage.getItem('sh_admin') === cfgOf(game).adminPinHash
  useEffect(() => {
    if (!unlocked) return
    store.list('secrets').then((s) => setCodes(Object.fromEntries(s.map((x) => [x.id, x.code]))))
  }, [unlocked, locations.length])
  if (game === undefined) return null
  if (!unlocked) return <div className="page narrow"><p>Open the Organizer page and unlock it first.</p><a href="#/admin">Organizer</a></div>
  return (
    <div className="print">
      <div className="noprint row between">
        <p>{locations.length} location QRs + 1 join QR. Use your browser's Print (A4, portrait).</p>
        <button onClick={() => window.print()}>Print</button>
      </div>
      <div className="qrgrid">
        <div className="qrcard">
          <div className="pc-head">SHADOW HUNT · JOIN</div>
          <QrImage text={appUrl('/join')} size={260} />
          <div className="pc-name">Scan to join the game</div>
        </div>
        {locations.map((l) => (
          <div key={l.id} className="qrcard">
            <div className="pc-head">SHADOW HUNT · {LABEL[l.type]}</div>
            {codes[l.id] ? <QrImage text={appUrl(`/s/${codes[l.id]}`)} size={260} /> : <div style={{ height: 260 }} />}
            <div className="pc-name">{l.name}</div>
            <div className="pc-code">Code: {codes[l.id]}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
