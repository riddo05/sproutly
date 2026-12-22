import { useEffect, useRef, useState } from 'react'

const OUT_SIZE = 256
const MIN_R = 44

export default function PhotoCropperModal({ file, onCancel, onCrop }) {
  const imgRef = useRef(null)
  const dragRef = useRef(null)
  const [src, setSrc] = useState('')
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [circle, setCircle] = useState({ cx: 0, cy: 0, r: 100 })
  const [isDark, setIsDark] = useState(
    () => document.documentElement.dataset.theme === 'dark'
  )

  useEffect(() => {
    const syncTheme = () =>
      setIsDark(document.documentElement.dataset.theme === 'dark')
    syncTheme()
    const obs = new MutationObserver(syncTheme)
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    })
    return () => obs.disconnect()
  }, [])

  useEffect(() => {
    if (!file) {
      setSrc('')
      setBox({ w: 0, h: 0 })
      return
    }
    const url = URL.createObjectURL(file)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const syncBox = () => {
    const img = imgRef.current
    if (!img) return
    const w = img.clientWidth || 0
    const h = img.clientHeight || 0
    if (!w || !h) return
    setBox({ w, h })
    const r = Math.max(MIN_R, Math.min(w, h) * 0.44)
    setCircle({ cx: w / 2, cy: h / 2, r: Math.min(r, Math.min(w, h) / 2) })
  }

  useEffect(() => {
    if (!src) return
    window.addEventListener('resize', syncBox)
    return () => window.removeEventListener('resize', syncBox)
  }, [src])

  if (!file || !src) return null

  const startMove = (e) => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    dragRef.current = {
      mode: 'move',
      x: e.clientX,
      y: e.clientY,
      cx: circle.cx,
      cy: circle.cy,
      r: circle.r,
    }
  }

  const startResize = (e) => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const rect = imgRef.current?.getBoundingClientRect()
    if (!rect) return
    dragRef.current = {
      mode: 'resize',
      rectLeft: rect.left,
      rectTop: rect.top,
      cx: circle.cx,
      cy: circle.cy,
    }
  }

  const onPointerMove = (e) => {
    const d = dragRef.current
    if (!d || !box.w || !box.h) return
    if (d.mode === 'move') {
      const nx = d.cx + (e.clientX - d.x)
      const ny = d.cy + (e.clientY - d.y)
      const cx = Math.min(box.w - d.r, Math.max(d.r, nx))
      const cy = Math.min(box.h - d.r, Math.max(d.r, ny))
      setCircle((prev) => ({ ...prev, cx, cy }))
    } else if (d.mode === 'resize') {
      const px = e.clientX - d.rectLeft
      const py = e.clientY - d.rectTop
      const dist = Math.hypot(px - d.cx, py - d.cy)
      const maxR = Math.min(d.cx, box.w - d.cx, d.cy, box.h - d.cy)
      const r = Math.min(maxR, Math.max(MIN_R, dist))
      setCircle((prev) => ({ ...prev, r }))
    }
  }

  const onPointerUp = () => {
    dragRef.current = null
  }

  const handleOk = () => {
    const img = imgRef.current
    if (!img || !box.w || !box.h) return
    const scaleX = (img.naturalWidth || box.w) / box.w
    const scaleY = (img.naturalHeight || box.h) / box.h
    const sx = Math.max(0, (circle.cx - circle.r) * scaleX)
    const sy = Math.max(0, (circle.cy - circle.r) * scaleY)
    const sw = Math.min((img.naturalWidth || box.w) - sx, circle.r * 2 * scaleX)
    const sh = Math.min((img.naturalHeight || box.h) - sy, circle.r * 2 * scaleY)
    const canvas = document.createElement('canvas')
    canvas.width = OUT_SIZE
    canvas.height = OUT_SIZE
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, OUT_SIZE, OUT_SIZE)
    onCrop(canvas.toDataURL('image/jpeg', 0.88))
  }

  const bg = isDark ? '#0d0d0f' : '#ffffff'
  const fg = isDark ? '#f4f4f5' : '#111111'
  const btnMuted = isDark ? '#27272a' : '#f4f4f5'
  const maskColor = isDark ? 'rgba(13, 13, 15, 0.62)' : 'rgba(255, 255, 255, 0.62)'
  const d = circle.r * 2
  const diag = circle.r * Math.SQRT1_2
  const handleX = circle.cx + diag
  const handleY = circle.cy + diag

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Crop photo"
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 220,
        background: bg,
        color: fg,
        display: 'flex',
        flexDirection: 'column',
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", sans-serif',
        touchAction: 'none',
        userSelect: 'none',
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      <div
        style={{
          height: '64px',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 1rem',
        }}
      >
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel"
          style={{
            width: '40px',
            height: '40px',
            borderRadius: '50%',
            border: 'none',
            background: btnMuted,
            color: fg,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            padding: 0,
          }}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M18 6L6 18" />
            <path d="M6 6l12 12" />
          </svg>
        </button>

        <span
          style={{
            fontSize: '1.05rem',
            fontWeight: 600,
            letterSpacing: '-0.01em',
            color: fg,
          }}
        >
          Crop photo
        </span>

        <button
          type="button"
          onClick={handleOk}
          aria-label="OK"
          style={{
            width: '40px',
            height: '40px',
            borderRadius: '50%',
            border: 'none',
            background: '#097739',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            padding: 0,
          }}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20 6L9 17l-5-5" />
          </svg>
        </button>
      </div>

      <div
        style={{
          flex: '1 1 auto',
          width: '100%',
          minHeight: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'relative',
            display: 'inline-block',
            lineHeight: 0,
            overflow: 'hidden',
          }}
        >
          <img
            ref={imgRef}
            src={src}
            alt="Selected"
            draggable={false}
            onLoad={syncBox}
            style={{
              display: 'block',
              width: '100vw',
              maxWidth: '520px',
              maxHeight: 'calc(100dvh - 110px)',
              objectFit: 'contain',
              pointerEvents: 'none',
            }}
          />

          {box.w > 0 && box.h > 0 && (
            <>
              <div
                onPointerDown={startMove}
                style={{
                  position: 'absolute',
                  left: `${circle.cx - circle.r}px`,
                  top: `${circle.cy - circle.r}px`,
                  width: `${d}px`,
                  height: `${d}px`,
                  borderRadius: '50%',
                  boxShadow: `0 0 0 9999px ${maskColor}`,
                  border: '2px solid #097739',
                  boxSizing: 'border-box',
                  cursor: 'grab',
                  touchAction: 'none',
                }}
              />
              <div
                onPointerDown={startResize}
                aria-label="Resize crop circle"
                style={{
                  position: 'absolute',
                  left: `${handleX - 13}px`,
                  top: `${handleY - 13}px`,
                  width: '26px',
                  height: '26px',
                  borderRadius: '50%',
                  background: '#097739',
                  border: `3px solid ${bg}`,
                  boxShadow: '0 2px 8px rgba(0,0,0,0.28)',
                  cursor: 'nwse-resize',
                  touchAction: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
