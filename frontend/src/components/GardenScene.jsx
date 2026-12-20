import { useEffect, useMemo, useRef, useState } from 'react'
import { ECOSYSTEM_EVENT, getNestedWorkStats, readNestedWork } from '../ecosystem'

const STAGE_NAMES = ['Seed', 'Sprout', 'Seedling', 'Young', 'Budding', 'Mature']
const BASE = '/tiles/iso_garden'

const TOPIC_SPECIES = [
  'oak',
  'pine',
  'willow',
  'cypress',
  'bush_pink',
  'bush_white',
  'bush_berry',
  'lavender',
  'poppy',
  'hydrangea',
  'tulip',
  'buttercup',
  'daisy',
  'marigold',
]

const TOPIC_SLOTS = [
  { x: 117, y: 66 },
  { x: 86, y: 74 },
  { x: 149, y: 74 },
  { x: 64, y: 86 },
  { x: 108, y: 84 },
  { x: 168, y: 86 },
  { x: 82, y: 98 },
  { x: 128, y: 96 },
  { x: 158, y: 104 },
  { x: 52, y: 100 },
  { x: 186, y: 98 },
  { x: 100, y: 112 },
  { x: 140, y: 114 },
  { x: 76, y: 116 },
  { x: 120, y: 126 },
  { x: 117, y: 136 },
]

const PERIMETER_PROPS = [
  { n: 'fence_se', x: 149, y: 66, fence: true },
  { n: 'fence_ne', x: 53, y: 104, fence: true },
  { n: 'fence_se', x: 211, y: 104, fence: true },
  { n: 'fence_long', x: 102, y: 136, fence: true },
  { n: 'fence_ne', x: 158, y: 134, fence: true },
]

const FLOWER_SPECIES = ['tulip', 'poppy', 'lavender', 'hydrangea', 'buttercup', 'daisy', 'marigold']

function stableHash(val) {
  const s = String(val ?? 0)
  let h = 0
  for (let i = 0; i < s.length; i += 1) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0
  }
  return h
}

function resolveStageIndex(topic) {
  const s = (topic?.stage || 'seed').toLowerCase()
  const f = typeof topic?.freshness === 'number' ? topic.freshness : 0.5
  if (s === 'seed') return 0
  if (s === 'sprout') return 1
  if (s === 'young') return 2
  if (s === 'leafy') return f > 0.65 ? 3 : 2
  if (s === 'blooming' || s === 'bloom') return 4
  if (s === 'tree' || s === 'fruit') return 5
  return Math.max(0, Math.min(5, Math.round(f * 5)))
}

function buildShadowCanvas(img) {
  const c = document.createElement('canvas')
  c.width = img.naturalWidth || img.width
  c.height = img.naturalHeight || img.height
  const cx = c.getContext('2d')
  cx.imageSmoothingEnabled = false
  cx.drawImage(img, 0, 0)
  cx.globalCompositeOperation = 'source-in'
  cx.fillStyle = '#0d2614'
  cx.fillRect(0, 0, c.width, c.height)
  cx.globalCompositeOperation = 'source-over'
  return c
}

function drawFloatingCliff(ctx, cxTop, cyTop, halfW, halfH, depth) {
  const leftX = cxTop - halfW
  const leftY = cyTop + halfH
  const botX = cxTop
  const botY = cyTop + halfH * 2
  const rightX = cxTop + halfW
  const rightY = cyTop + halfH

  ctx.save()
  const drop = ctx.createRadialGradient(botX, botY + depth + 16, 12, botX, botY + depth + 16, halfW * 0.92)
  drop.addColorStop(0, 'rgba(15, 38, 22, 0.24)')
  drop.addColorStop(0.55, 'rgba(15, 38, 22, 0.08)')
  drop.addColorStop(1, 'rgba(15, 38, 22, 0)')
  ctx.fillStyle = drop
  ctx.beginPath()
  ctx.ellipse(botX, botY + depth + 16, halfW * 0.92, halfH * 0.48, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  const leftGrad = ctx.createLinearGradient(leftX, leftY, botX, botY + depth)
  leftGrad.addColorStop(0, '#6a523b')
  leftGrad.addColorStop(0.45, '#553f2c')
  leftGrad.addColorStop(1, '#3d2c1e')
  ctx.fillStyle = leftGrad
  ctx.beginPath()
  ctx.moveTo(leftX, leftY)
  ctx.lineTo(botX, botY)
  ctx.lineTo(botX, botY + depth)
  ctx.lineTo(leftX, leftY + depth)
  ctx.closePath()
  ctx.fill()

  const rightGrad = ctx.createLinearGradient(botX, botY, rightX, rightY + depth)
  rightGrad.addColorStop(0, '#85674b')
  rightGrad.addColorStop(0.5, '#6b5139')
  rightGrad.addColorStop(1, '#4c3827')
  ctx.fillStyle = rightGrad
  ctx.beginPath()
  ctx.moveTo(botX, botY)
  ctx.lineTo(rightX, rightY)
  ctx.lineTo(rightX, rightY + depth)
  ctx.lineTo(botX, botY + depth)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#4e7c33'
  ctx.beginPath()
  ctx.moveTo(leftX, leftY)
  ctx.lineTo(botX, botY)
  ctx.lineTo(botX, botY + 5)
  ctx.lineTo(leftX, leftY + 5)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#62943f'
  ctx.beginPath()
  ctx.moveTo(botX, botY)
  ctx.lineTo(rightX, rightY)
  ctx.lineTo(rightX, rightY + 5)
  ctx.lineTo(botX, botY + 5)
  ctx.closePath()
  ctx.fill()
}

function drawWeed(ctx, x, y, t, scale) {
  const sway = Math.sin(t * 2.1 + x * 0.1) * 1.4
  ctx.save()
  ctx.fillStyle = 'rgba(18, 30, 14, 0.25)'
  ctx.beginPath()
  ctx.ellipse(x, y + 1, 7 * scale * 0.45, 3 * scale * 0.45, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = '#3f5228'
  ctx.lineWidth = Math.max(1.2, 0.7 * scale)
  ctx.lineCap = 'round'
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath()
    ctx.moveTo(x + i * 1.5, y)
    ctx.quadraticCurveTo(x + i * 3 + sway, y - 5 * (scale * 0.5), x + i * 4.5 + sway * 1.4, y - 9 * (scale * 0.45))
    ctx.stroke()
  }
  ctx.restore()
}

export default function GardenScene({
  data,
  userId = null,
  popId = null,
  stageTransition = null,
  highlightNext = false,
  pure = false,
  onPlant,
}) {
  const canvasRef = useRef(null)
  const assetsRef = useRef(null)
  const hitBoxesRef = useRef([])
  const popMapRef = useRef(new Map())
  const hoveredRef = useRef(null)
  const [loaded, setLoaded] = useState(false)
  const [ecoTick, setEcoTick] = useState(0)
  const [hovered, setHovered] = useState(null)
  const [timelapseActive, setTimelapseActive] = useState(false)
  const [timelapsePct, setTimelapsePct] = useState(0)
  const [timelapseLabel, setTimelapseLabel] = useState('Seed')
  const timelapseStartRef = useRef(0)
  const timelapseActiveRef = useRef(false)
  const windBoost = 1

  const subjects = data?.subjects || []
  const nextId = data?.next?.id ?? null

  const { topicItems, totalLate } = useMemo(() => {
    const list = []
    let late = 0
    subjects.forEach((subj) => {
      late += subj.late ?? subj.overdue_count ?? 0
      ;(subj.topics || []).forEach((topic) => {
        const seed = stableHash(topic.id ?? `${subj.name}:${topic.name}`)
        list.push({
          topic,
          subjectName: subj.name,
          species: TOPIC_SPECIES[seed % TOPIC_SPECIES.length],
          slot: TOPIC_SLOTS[list.length % TOPIC_SLOTS.length],
          phase: (seed % 120) / 10,
        })
      })
    })
    return { topicItems: list.slice(0, TOPIC_SLOTS.length), totalLate: late }
  }, [subjects])

  useEffect(() => {
    const onEco = () => setEcoTick((v) => v + 1)
    window.addEventListener(ECOSYSTEM_EVENT, onEco)
    return () => window.removeEventListener(ECOSYSTEM_EVENT, onEco)
  }, [])

  useEffect(() => {
    if (popId != null) {
      popMapRef.current.set(String(popId), performance.now())
    }
  }, [popId, stageTransition])

  useEffect(() => {
    timelapseActiveRef.current = timelapseActive
  }, [timelapseActive])

  function startTimelapse() {
    if (timelapseActive) {
      setTimelapseActive(false)
      setTimelapsePct(0)
      return
    }
    timelapseStartRef.current = performance.now()
    setTimelapsePct(0)
    setTimelapseLabel('Seed')
    setTimelapseActive(true)
  }

  useEffect(() => {
    let cancelled = false
    async function load() {
      const res = await fetch(`${BASE}/atlas.json`)
      const atlas = await res.json()

      const loadImg = (src) =>
        new Promise((resolve, reject) => {
          const img = new Image()
          img.onload = () => resolve(img)
          img.onerror = reject
          img.src = src
        })

      const ground = await loadImg(`${BASE}/${atlas.ground.file}`)

      const plants = {}
      await Promise.all(
        Object.entries(atlas.plants).map(async ([name, meta]) => {
          const src = `${BASE}/plants_x4/${name}.png`
          let img
          let mult = 4
          try {
            img = await loadImg(src)
          } catch {
            img = await loadImg(`${BASE}/${meta.file}`)
            mult = 1
          }
          plants[name] = {
            ...meta,
            img,
            shadow: buildShadowCanvas(img),
            mult,
          }
        }),
      )

      const fences = {}
      await Promise.all(
        Object.entries(atlas.fences).map(async ([name, meta]) => {
          const img = await loadImg(`${BASE}/${meta.file}`)
          fences[name] = {
            ...meta,
            img,
            shadow: buildShadowCanvas(img),
          }
        }),
      )

      if (!cancelled) {
        assetsRef.current = { atlas, ground, plants, fences }
        setLoaded(true)
      }
    }
    load().catch((err) => console.error('GardenScene tileset load error:', err))
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!loaded || !canvasRef.current || !assetsRef.current) return
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const { atlas, ground, plants, fences } = assetsRef.current

    const ART_W = 264
    const ART_H = 182
    const OFF_X = -1
    const OFF_Y = 2

    const motes = Array.from({ length: 14 }, (_, i) => ({
      x: (i * 19.3) % ART_W,
      y: 20 + ((i * 23.7) % (ART_H - 42)),
      r: 0.55 + (i % 3) * 0.25,
      sp: 0.14 + (i % 4) * 0.05,
      ph: i * 1.1,
    }))

    let rafId = 0
    const start = performance.now()
    const TIMELAPSE_MS = 7800
    const HOLD_END_MS = 1600
    let lastUiUpdate = 0

    function render(now) {
      const t = (now - start) / 1000

      // Smooth timelapse progress (0 -> 1 over TIMELAPSE_MS, hold at Mature, then exit)
      let tlProgress = null
      if (timelapseActiveRef.current) {
        const elapsed = now - timelapseStartRef.current
        const raw = Math.min(1, elapsed / TIMELAPSE_MS)
        tlProgress = raw
        if (now - lastUiUpdate > 60) {
          lastUiUpdate = now
          setTimelapsePct(Math.round(raw * 100))
          setTimelapseLabel(STAGE_NAMES[Math.min(5, Math.floor(raw * 5.99))])
        }
        if (elapsed >= TIMELAPSE_MS + HOLD_END_MS) {
          timelapseActiveRef.current = false
          setTimelapseActive(false)
          setTimelapsePct(0)
          tlProgress = null
        }
      }
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const cw = Math.max(320, Math.round(rect.width))
      const ch = Math.max(240, Math.round(rect.height))

      if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
        canvas.width = cw * dpr
        canvas.height = ch * dpr
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, cw, ch)

      const scale = Math.min(cw / ART_W, ch / ART_H) * 0.92
      const drawX = (cw - ART_W * scale) / 2
      const drawY = (ch - ART_H * scale) / 2

      // Clean neutral backdrop (no yellow tint)

      ctx.save()
      ctx.translate(drawX, drawY)
      ctx.scale(scale, scale)

      // Subtle soft shadow under the grass diamond (no dirt cliff)
      ctx.save()
      ctx.fillStyle = 'rgba(15, 35, 20, 0.08)'
      ctx.beginPath()
      ctx.moveTo(133 + OFF_X, 51 + OFF_Y)
      ctx.lineTo(245 + OFF_X, 107 + OFF_Y)
      ctx.lineTo(133 + OFF_X, 163 + OFF_Y)
      ctx.lineTo(21 + OFF_X, 107 + OFF_Y)
      ctx.closePath()
      ctx.fill()
      ctx.restore()

      ctx.imageSmoothingEnabled = false
      const [tw, th] = atlas.ground.cell
      atlas.tiles.forEach((tile) => {
        ctx.drawImage(ground, tile.v * tw, 0, tw, th, tile.x + OFF_X, tile.y + OFF_Y, tw, th)
      })



      const queue = []

      PERIMETER_PROPS.forEach((p, i) => {
        if (p.fence) {
          queue.push({ kind: 'fence', name: p.n, x: p.x + OFF_X, y: p.y + OFF_Y, key: `f-${i}` })
        } else {
          queue.push({
            kind: 'ambient',
            name: p.n,
            x: p.x + OFF_X,
            y: p.y + OFF_Y,
            stage:
              tlProgress != null
                ? Math.max(0, Math.min(5, Math.round(Math.max(0, (tlProgress - (i % 4) * 0.06) / 0.82) * 5)))
                : 5,
            phase: p.phase || i,
            key: `a-${i}`,
          })
        }
      })

      topicItems.forEach((item, idx) => {
        const stagger = (idx % 6) * 0.055
        const tlStage =
          tlProgress != null
            ? Math.max(0, Math.min(5, Math.round(Math.max(0, (tlProgress - stagger) / (1 - 0.28)) * 5)))
            : resolveStageIndex(item.topic)
        queue.push({
          kind: 'topic',
          name: item.species,
          ...item,
          x: item.slot.x + OFF_X,
          y: item.slot.y + OFF_Y,
          stage: tlStage,
        })
      })

      queue.sort((a, b) => a.y - b.y)

      const sunSkew = 0.72 + Math.sin(t * 0.25) * 0.03
      const sunScaleY = 0.34
      const newHitBoxes = []

      ctx.save()
      ctx.beginPath()
      ctx.moveTo(133 + OFF_X, 48 + OFF_Y)
      ctx.lineTo(245 + OFF_X, 104 + OFF_Y)
      ctx.lineTo(133 + OFF_X, 160 + OFF_Y)
      ctx.lineTo(21 + OFF_X, 104 + OFF_Y)
      ctx.closePath()
      ctx.clip()

      queue.forEach((obj) => {
        if (obj.kind === 'fence') {
          const f = fences[obj.name]
          if (!f) return
          const [fw, fh] = f.size
          const [ax, ay] = f.anchor
          ctx.save()
          ctx.translate(obj.x, obj.y)
          ctx.transform(1, 0.04, 0.56, 0.24, 0, 0)
          ctx.globalAlpha = 0.16
          ctx.filter = 'blur(0.9px)'
          ctx.drawImage(f.shadow, -ax, -ay, fw, fh)
          ctx.filter = 'none'
          ctx.restore()
          return
        }

        const p = plants[obj.name]
        if (!p) return
        const [cellW, cellH] = p.cell
        const [ax, ay] = p.anchor
        const m = p.mult
        const frame = Math.floor((t * p.fps * windBoost + obj.phase * 2) % atlas.frames)
        const stageRow = obj.stage
        const stageFactor = 0.35 + (stageRow / 5) * 0.65
        const isTree = p.type === 'tree'
        const isBush = p.type === 'bush'
        const swayPx = Math.sin(t * (p.fps * 0.36) * windBoost + obj.phase) * (isTree ? 0.06 : 0.03)

        ctx.save()
        ctx.translate(obj.x, obj.y)
        ctx.transform(1, 0.05, 0.58 + swayPx, 0.26 * (isTree ? 1.05 : 0.85), 0, 0)
        ctx.globalAlpha = isTree ? 0.18 * stageFactor : isBush ? 0.16 * stageFactor : 0.12 * stageFactor
        ctx.filter = 'blur(1.2px)'
        ctx.drawImage(
          p.shadow,
          frame * cellW * m,
          stageRow * cellH * m,
          cellW * m,
          cellH * m,
          -ax,
          -ay,
          cellW,
          cellH,
        )
        ctx.filter = 'none'
        ctx.restore()

        const aoRx = (isTree ? 7.5 : isBush ? 6.2 : 4.2) * stageFactor
        const aoRy = (isTree ? 2.6 : 1.9) * stageFactor
        ctx.save()
        ctx.globalAlpha = 0.24 * stageFactor
        ctx.fillStyle = '#0c2412'
        ctx.filter = 'blur(0.8px)'
        ctx.beginPath()
        ctx.ellipse(obj.x, obj.y + 0.3, aoRx, aoRy, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.filter = 'none'
        ctx.restore()
      })

      ctx.restore()

      const weedCoords = [
        [68 + OFF_X, 122 + OFF_Y],
        [82 + OFF_X, 129 + OFF_Y],
        [152 + OFF_X, 126 + OFF_Y],
        [128 + OFF_X, 138 + OFF_Y],
      ]
      for (let i = 0; i < Math.min(4, totalLate); i++) {
        drawWeed(ctx, weedCoords[i][0], weedCoords[i][1], t, 2.2)
      }

      queue.forEach((obj) => {
        if (obj.kind === 'fence') {
          const f = fences[obj.name]
          if (!f) return
          const [fw, fh] = f.size
          const [ax, ay] = f.anchor
          ctx.drawImage(f.img, obj.x - ax, obj.y - ay, fw, fh)
          return
        }

        const p = plants[obj.name]
        if (!p) return
        const [cellW, cellH] = p.cell
        const [ax, ay] = p.anchor
        const m = p.mult
        const frame = Math.floor((t * p.fps * windBoost + obj.phase * 2) % atlas.frames)
        const stageRow = obj.stage

        let bounce = 1
        if (obj.kind === 'topic') {
          const pt = popMapRef.current.get(String(obj.topic.id))
          if (pt) {
            const elapsed = (now - pt) / 1000
            if (elapsed < 0.7) {
              bounce = 1 + Math.sin(elapsed * Math.PI * 3.5) * 0.14 * (1 - elapsed / 0.7)
            }
          }
        }

        const isNext = obj.kind === 'topic' && highlightNext && nextId != null && obj.topic.id === nextId
        const isHover = obj.kind === 'topic' && hoveredRef.current?.id === obj.topic.id

        if (isNext || isHover) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 4)
          ctx.save()
          ctx.strokeStyle = isHover ? '#16a34a' : `rgba(37, 99, 235, ${0.55 + pulse * 0.4})`
          ctx.lineWidth = isHover ? 1.5 : 1.15
          ctx.beginPath()
          ctx.ellipse(obj.x, obj.y + 0.5, 11 + pulse * 2.5, 5 + pulse * 1.1, 0, 0, Math.PI * 2)
          ctx.stroke()
          ctx.restore()
        }

        ctx.save()
        ctx.translate(obj.x, obj.y)
        if (bounce !== 1 || isHover) {
          const s = bounce * (isHover ? 1.06 : 1)
          ctx.scale(s, s)
        }
        if (obj.kind === 'topic') {
          const cond = obj.topic?.condition
          if (cond === 'wilting') {
            ctx.rotate(0.14)
            ctx.filter = 'saturate(0.45) brightness(0.84)'
          } else if (cond === 'drooping') {
            ctx.rotate(0.06)
            ctx.filter = 'saturate(0.75) brightness(0.94)'
          } else if (cond === 'lush') {
            ctx.filter = 'saturate(1.12) brightness(1.04)'
          }
        }
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(
          p.img,
          frame * cellW * m,
          stageRow * cellH * m,
          cellW * m,
          cellH * m,
          -ax,
          -ay,
          cellW,
          cellH,
        )
        ctx.filter = 'none'
        ctx.restore()

        if (obj.kind === 'topic') {
          const screenX = drawX + obj.x * scale
          const screenY = drawY + obj.y * scale
          const hitW = Math.max(28, cellW * 0.78 * scale)
          const hitH = Math.max(30, cellH * (0.35 + (stageRow / 5) * 0.65) * scale)
          newHitBoxes.push({
            id: obj.topic.id,
            topic: obj.topic,
            subjectName: obj.subjectName,
            stageName: STAGE_NAMES[stageRow],
            species: obj.name,
            x: screenX,
            y: screenY,
            left: screenX - hitW / 2,
            right: screenX + hitW / 2,
            top: screenY - hitH,
            bottom: screenY + 10,
          })

          if (isHover || isNext) {
            ctx.save()
            ctx.font = '600 4.6px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
            const pct = Math.round((obj.topic.freshness ?? 0) * 100)
            const label = `${obj.topic.name} · ${pct}%`
            const twPx = ctx.measureText(label).width + 6
            const lx = obj.x - twPx / 2
            const ly = obj.y - Math.max(12, cellH * (0.35 + (stageRow / 5) * 0.55)) - 9
            ctx.fillStyle = 'rgba(255, 255, 255, 0.94)'
            ctx.strokeStyle = isHover ? '#16a34a' : '#2563eb'
            ctx.lineWidth = 0.55
            ctx.beginPath()
            ctx.roundRect(lx, ly, twPx, 7.6, 3.8)
            ctx.fill()
            ctx.stroke()
            ctx.fillStyle = '#0f172a'
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.fillText(label, obj.x, ly + 4)
            ctx.restore()
          }
        }
      })

      motes.forEach((mote) => {
        const mx = (mote.x + t * mote.sp * 16 * windBoost) % ART_W
        const my = mote.y + Math.sin(t * 1.1 + mote.ph) * 2.5
        const alpha = 0.16 + 0.18 * (0.5 + 0.5 * Math.sin(t * 1.8 + mote.ph))
        ctx.fillStyle = `rgba(255, 250, 210, ${alpha})`
        ctx.beginPath()
        ctx.arc(mx, my, mote.r, 0, Math.PI * 2)
        ctx.fill()
      })

      ctx.restore()
      hitBoxesRef.current = newHitBoxes
      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)
    return () => window.cancelAnimationFrame(rafId)
  }, [loaded, topicItems, totalLate, highlightNext, nextId])

  function findHit(clientX, clientY) {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return null
    const x = clientX - rect.left
    const y = clientY - rect.top
    for (let i = hitBoxesRef.current.length - 1; i >= 0; i--) {
      const box = hitBoxesRef.current[i]
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
        return box
      }
    }
    return null
  }

  function handleMove(e) {
    const hit = findHit(e.clientX, e.clientY)
    hoveredRef.current = hit
    setHovered(hit)
  }

  function handleClick(e) {
    const hit = findHit(e.clientX, e.clientY)
    if (hit && onPlant) onPlant(hit.id)
  }

  return (
    <figure className="garden-figure" style={{ margin: 0, width: '100%' }}>
      <div
        className="scene"
        style={{
          position: 'relative',
          width: '100%',
          height: pure ? 'min(72vh, 580px)' : '360px',
          borderRadius: '18px',
          background: 'transparent',
          overflow: 'hidden',
        }}
      >
        <canvas
          ref={canvasRef}
          onMouseMove={handleMove}
          onMouseLeave={() => {
            hoveredRef.current = null
            setHovered(null)
          }}
          onClick={handleClick}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
            cursor: hovered ? 'pointer' : 'default',
          }}
          aria-label="Your animated isometric study garden"
        />

        {!loaded && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'grid',
              placeItems: 'center',
              fontSize: '13px',
              color: '#475569',
            }}
          >
            Loading living garden...
          </div>
        )}

        {hovered && (
          <div
            style={{
              position: 'absolute',
              left: 12,
              bottom: 12,
              padding: '8px 12px',
              borderRadius: '12px',
              background: 'rgba(255,255,255,0.94)',
              border: '1px solid rgba(15,23,42,0.08)',
              boxShadow: '0 8px 24px rgba(15,23,42,0.10)',
              fontSize: '12px',
              lineHeight: 1.35,
              pointerEvents: 'none',
            }}
          >
            <strong style={{ display: 'block', color: '#0f172a' }}>{hovered.topic.name}</strong>
            <span style={{ color: '#475569' }}>
              {hovered.subjectName} · {hovered.stageName} · {Math.round((hovered.topic.freshness ?? 0) * 100)}% fresh
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={startTimelapse}
          aria-label={timelapseActive ? 'Stop garden timelapse' : 'Play garden timelapse'}
          style={{
            position: 'absolute',
            right: 12,
            bottom: 12,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '7px',
            padding: '7px 14px',
            borderRadius: '999px',
            border: timelapseActive ? '1px solid rgba(21,128,61,0.35)' : '1px solid rgba(15,23,42,0.10)',
            background: timelapseActive ? '#15803d' : 'rgba(255,255,255,0.92)',
            color: timelapseActive ? '#ffffff' : '#0f172a',
            boxShadow: '0 4px 14px rgba(15,23,42,0.08)',
            backdropFilter: 'blur(8px)',
            fontSize: '12px',
            fontWeight: 600,
            cursor: 'pointer',
            overflow: 'hidden',
            transition: 'transform 140ms ease, background 180ms ease',
          }}
        >
          <span aria-hidden="true" style={{ fontSize: '10px', lineHeight: 1 }}>
            {timelapseActive ? '■' : '▶'}
          </span>
          <span>
            {timelapseActive ? `${timelapseLabel} · ${timelapsePct}%` : 'Timelapse'}
          </span>
          {timelapseActive && (
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 0,
                bottom: 0,
                height: '2px',
                width: `${timelapsePct}%`,
                background: '#86efac',
                transition: 'width 60ms linear',
              }}
            />
          )}
        </button>
      </div>

      {/* Temporary debug panel showing raw inputs the garden receives */}
      <details style={{ marginTop: 10, padding: '8px 12px', borderRadius: 10, border: '1px dashed #b7ceb9', background: '#f8fbf8', fontSize: 12 }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600, color: '#1f6b43' }}>
          Garden Debug Inputs ({topicItems.length} plant{topicItems.length === 1 ? '' : 's'})
        </summary>
        {topicItems.length ? (
          <ul style={{ margin: '8px 0 0', paddingLeft: 16, display: 'grid', gap: 4 }}>
            {topicItems.map(({ topic, subjectName }) => (
              <li key={topic.id} style={{ color: '#1e293b' }}>
                <strong>{topic.name}</strong> ({subjectName}): focusMinutes=<code>{topic.focusMinutes ?? 0}</code>,
                bleepScores=<code>[{Array.isArray(topic.bleepScores) ? topic.bleepScores.join(', ') : ''}]</code>,
                health=<code>{topic.health ?? 0}</code>, stage=<code>{topic.stage ?? 'seed'}</code>,
                fresh=<code>{Math.round((topic.freshness ?? 0) * 100)}%</code>
              </li>
            ))}
          </ul>
        ) : (
          <p style={{ margin: '6px 0 0', color: '#475569' }}>No topics yet.</p>
        )}
      </details>
    </figure>
  )
}
