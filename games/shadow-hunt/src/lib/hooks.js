import { useEffect, useState } from 'react'
import { store } from './store.js'

export function useCol(name) {
  const [v, setV] = useState(null)
  useEffect(() => store.listen(name, setV), [name])
  return v
}

export function useRecent(name, field, n) {
  const [v, setV] = useState(null)
  useEffect(() => store.listenRecent(name, field, n, setV), [name, field, n])
  return v
}

export function useDoc(col, id) {
  const [v, setV] = useState(undefined)
  useEffect(() => (id ? store.listenDoc(col, id, setV) : setV(null)), [col, id])
  return v
}

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t) }, [ms])
  return now
}

// Live GPS position (best effort; indoor accuracy is often 10–50 m)
export function usePosition(enabled = true) {
  const [pos, setPos] = useState(null)
  const [err, setErr] = useState(null)
  useEffect(() => {
    if (!enabled || !navigator.geolocation) return
    const id = navigator.geolocation.watchPosition(
      (p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
      (e) => setErr(e.message),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 },
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [enabled])
  return { pos, err }
}

export const fmtClock = (ms) => {
  if (ms == null) return '--:--'
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
