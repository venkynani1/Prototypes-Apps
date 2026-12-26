import { useEffect, useState } from 'react'
import { store } from '../lib/store.js'
import { distanceM, bearingDeg, compass, mapsLink } from '../lib/geo.js'

export function usePhoto(locId) {
  const [photo, setPhoto] = useState(null)
  useEffect(() => {
    let on = true
    setPhoto(null)
    if (locId) store.get('photos', locId).then((p) => on && setPhoto(p?.data || null))
    return () => { on = false }
  }, [locId])
  return photo
}

export default function LocationCard({ loc, label, pos, accent }) {
  const photo = usePhoto(loc?.id)
  if (!loc) return null
  const hasGps = loc.lat != null && loc.lng != null
  let nav = null
  if (hasGps && pos) {
    const d = distanceM(pos, loc)
    const reliable = pos.acc < 60
    nav = d < Math.max(15, pos.acc)
      ? 'You are very close. Look around for the QR!'
      : `About ${Math.round(d)} m to the ${compass(bearingDeg(pos, loc))}${reliable ? '' : ' (GPS is weak indoors; trust the photo & hint)'}`
  }
  return (
    <div className="card loc" style={accent ? { borderColor: accent } : undefined}>
      {label && <div className="eyebrow">{label}</div>}
      <h2>{loc.name}</h2>
      <div className="chips">
        {loc.floor && <span className="chip">📍 {loc.floor}</span>}
        {loc.building && <span className="chip">🏢 {loc.building}</span>}
      </div>
      {photo ? <img className="locphoto" src={photo} alt={loc.name} /> : <div className="locphoto empty">No photo</div>}
      {loc.hint && <p className="hint">🧭 {loc.hint}</p>}
      {nav && <p className="nav">{nav}</p>}
      {hasGps && <a className="btn ghost small" href={mapsLink(loc)} target="_blank" rel="noreferrer">Open in Google Maps</a>}
    </div>
  )
}
