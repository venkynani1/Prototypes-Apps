import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import jsQR from 'jsqr'

export const appUrl = (hashPath) => `${location.origin}${location.pathname}#${hashPath}`

export function parseQr(text) {
  const t = String(text || '').trim()
  const m = t.match(/#\/(s|b)\/([A-Za-z0-9]+)/)
  if (m) return { kind: m[1] === 's' ? 'loc' : 'badge', value: m[2] }
  if (/^[A-Za-z0-9]{6}$/.test(t)) return { kind: 'loc', value: t.toUpperCase() }
  return { kind: 'unknown', value: t }
}

export function QrImage({ text, size = 220, className = '' }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    QRCode.toDataURL(text, { width: size * 2, margin: 1, errorCorrectionLevel: 'M' }).then(setSrc)
  }, [text, size])
  return src ? <img className={`qr ${className}`} src={src} width={size} height={size} alt="QR code" /> : <div style={{ width: size, height: size }} />
}

// Camera scanner with manual-code fallback
export function QrScanner({ onResult, onClose, title = 'Scan QR', manualLabel = 'Or type the code printed under the QR' }) {
  const videoRef = useRef(null)
  const [err, setErr] = useState('')
  const [manual, setManual] = useState('')
  const done = useRef(false)

  useEffect(() => {
    let stream, raf
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const tick = () => {
      const v = videoRef.current
      if (v && v.readyState >= 2 && !done.current) {
        canvas.width = v.videoWidth; canvas.height = v.videoHeight
        ctx.drawImage(v, 0, 0)
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
        const code = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
        if (code?.data) { done.current = true; navigator.vibrate?.(80); onResult(code.data); return }
      }
      raf = requestAnimationFrame(tick)
    }
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play() }
        raf = requestAnimationFrame(tick)
      } catch (e) {
        setErr('Camera not available. Allow camera access, or type the code below.')
      }
    })()
    return () => { cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()) }
  }, [onResult])

  return (
    <div className="overlay">
      <div className="sheet">
        <div className="row between"><h3>{title}</h3><button className="ghost" onClick={onClose}>Close</button></div>
        <div className="scanbox">
          <video ref={videoRef} playsInline muted />
          <div className="scanframe" />
        </div>
        {err && <p className="warn">{err}</p>}
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) onResult(manual.trim()) }}>
          <input placeholder={manualLabel} value={manual} onChange={(e) => setManual(e.target.value.toUpperCase())} autoCapitalize="characters" />
          <button type="submit">Go</button>
        </form>
      </div>
    </div>
  )
}
