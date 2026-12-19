import React, { useEffect, useRef, useState } from 'react'

const HUE = [350, 38, 265, 15, 205]
const LEAF = 'M0,0 C6,-7 17,-7 25,0 C17,6 6,6 0,0Z'

const TILE_W = 128
const TILE_H = 64
const CLIFF_H = 88

// Spiced-up rich meadow tilemap with balanced light/mid/dark grass, flowers, pebbles & tufts
const GROUND_GRID = [
  ['dark_flowers', 'grass_tufts', 'grass_clover', 'mid_on_light_1111', 'grass_flowers', 'dark_tufts'],
  ['grass_clover', 'mid_on_light_1111', 'light_flowers', 'grass_patch', 'mid_on_light_1111', 'grass_clover'],
  ['grass_flowers', 'light_clover', 'grass_tufts', 'mid_on_light_1111', 'light_flowers', 'grass_pebbles'],
  ['mid_on_light_1111', 'grass_patch', 'light_flowers', 'grass_flowers', 'grass_clover', 'mid_on_light_1111'],
  ['grass_pebbles', 'grass_flowers', 'mid_on_light_1111', 'grass_tufts', 'light_clover', 'dark_tufts'],
  ['dark_tufts', 'grass_clover', 'grass_pebbles', 'mid_on_light_1111', 'grass_flowers', 'grass_clover'],
]

// Distinct tree sprites assigned 1-to-1 to thriving topics (one tree or plant per topic!)
const TOPIC_TREES = [
  '/tiles/trees/01_oak.png',
  '/tiles/trees/07_blossom.png',
  '/tiles/trees/02_pine.png',
  '/tiles/trees/06_birch.png',
  '/tiles/trees/04_willow.png',
  '/tiles/trees/09_bonsai.png',
]

const TOPIC_BUSHES = [
  '/tiles/bushes/03_flowering.png',
  '/tiles/bushes/01_round.png',
  '/tiles/bushes/02_wide.png',
]

// Measured solid opaque pixel baseline inside each 480x600 sprite PNG
function getSpriteAnchorRatio(href) {
  if (href.includes('/trees/')) return 568 / 600
  if (href.includes('/bushes/')) return 572 / 600
  if (href.includes('rock_')) return 562 / 600
  if (href.includes('tall_grass')) return 558 / 600
  return 566 / 600
}

// Well-spaced isometric grid slots so each topic's single tree/plant breathes clearly
const PLANT_SLOTS = [
  { col: 1.5, row: 1.5 },
  { col: 3.4, row: 1.4 },
  { col: 4.5, row: 2.8 },
  { col: 1.4, row: 3.4 },
  { col: 2.85, row: 2.85 },
  { col: 3.65, row: 4.2 },
  { col: 2.15, row: 4.55 },
  { col: 0.9, row: 2.3 },
  { col: 4.75, row: 1.7 },
  { col: 4.65, row: 4.25 },
  { col: 1.15, row: 4.65 },
  { col: 2.85, row: 1.0 },
]

// Subtle non-tree ground accents only (rocks, tiny daisies, grass tufts)
const GROUND_ACCENTS = [
  { href: '/tiles/props/rock_medium.png', col: 0.55, row: 1.35, height: 54, kind: 'rock' },
  { href: '/tiles/props/rock_small.png', col: 5.15, row: 0.85, height: 42, kind: 'rock' },
  { href: '/tiles/props/flower_patch.png', col: 2.35, row: 0.75, height: 50, kind: 'small' },
  { href: '/tiles/props/daisy_tall.png', col: 5.15, row: 2.15, height: 56, kind: 'small' },
  { href: '/tiles/props/daisy_short.png', col: 0.75, row: 3.95, height: 50, kind: 'small' },
  { href: '/tiles/props/tall_grass.png', col: 4.1, row: 5.2, height: 54, kind: 'small' },
  { href: '/tiles/props/flower_patch.png', col: 1.9, row: 5.25, height: 48, kind: 'small' },
]

function tileUrl(name) {
  if (
    name.startsWith('mid_') ||
    name.startsWith('dark_on_') ||
    name.startsWith('light_on_') ||
    name.startsWith('side_')
  ) {
    return `/tiles/ground/${name}.png`
  }
  return `/tiles/variants/${name}.png`
}

function isoToScreen(col, row, originX, originY) {
  return {
    x: originX + (col - row) * (TILE_W / 2),
    y: originY + (col + row) * (TILE_H / 2),
  }
}

/* Smooth proportional progress helper (0 -> 1) with cubic smoothstep */
function rangeProgress(p, start, end) {
  if (p <= start) return 0
  if (p >= end) return 1
  const t = (p - start) / (end - start)
  return t * t * (3 - 2 * t)
}

/* Scroll-linked continuous progress hook tightly synced via rAF */
function useScrollDisassembly(trackRef, pure) {
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (prefersReduced) {
      setProgress(0)
      return undefined
    }

    let rafId = null

    const compute = () => {
      rafId = null
      const el = trackRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const vh = window.innerHeight || 1

      let raw = 0
      if (pure) {
        const scrollable = Math.max(1, el.offsetHeight - vh)
        raw = -rect.top / scrollable
      } else {
        // Inline Today meadow: crisp exploded-view reveal as user scrolls past it
        const startOffset = vh * 0.24
        const distance = Math.max(300, rect.height * 0.85)
        raw = (startOffset - rect.top) / distance
      }
      setProgress(Math.max(0, Math.min(1, raw)))
    }

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(compute)
      }
    }

    compute()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [trackRef, pure])

  return progress
}

function IsoSprite({ href, x, y, height, opacity = 1, className = '', style }) {
  const width = height * (480 / 600)
  const anchorRatio = getSpriteAnchorRatio(href)
  const drawX = x - width / 2
  const drawY = y - height * anchorRatio
  return (
    <image
      href={href}
      x={drawX}
      y={drawY}
      width={width}
      height={height}
      opacity={opacity}
      className={className}
      style={style}
    />
  )
}

function RootTuft({ x, y, scale = 1, opacity = 1 }) {
  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`} pointerEvents="none" opacity={opacity}>
      <path d="M-9,1 Q-12,-4 -8,-7 Q-7,-2 -4,1" fill="#4f9937" stroke="#2c6122" strokeWidth="1.05" strokeLinejoin="round" />
      <path d="M8,1 Q12,-4 9,-7 Q7,-2 4,1" fill="#63ad3d" stroke="#2c6122" strokeWidth="1.05" strokeLinejoin="round" />
      <path d="M-2,2 Q0,-3 2,2" fill="#75b33e" stroke="#2c6122" strokeWidth="0.9" strokeLinejoin="round" />
    </g>
  )
}

function GroundShadow({ x, y, kind, height, liftProgress = 0 }) {
  const scale = kind === 'tree' ? height / 145 : kind === 'bush' ? height / 74 : height / 58
  const spreadFactor = 1 + liftProgress * 0.48
  const fadeFactor = Math.max(0.1, 1 - liftProgress * 0.8)
  const offsetShift = liftProgress * 10

  if (kind === 'tree') {
    return (
      <g pointerEvents="none" opacity={fadeFactor}>
        <ellipse
          cx={x + 22 * scale + offsetShift}
          cy={y + 8 * scale + offsetShift * 0.3}
          rx={28 * scale * spreadFactor}
          ry={10.5 * scale * spreadFactor}
          transform={`rotate(22 ${x + 22 * scale + offsetShift} ${y + 8 * scale + offsetShift * 0.3})`}
          fill="url(#shadowCastSoft)"
          filter="url(#castBlur)"
          opacity="0.6"
        />
        <ellipse
          cx={x}
          cy={y - 1.5}
          rx={12.5 * scale}
          ry={4.6 * scale}
          fill="#052112"
          filter="url(#aoBlur)"
          opacity={0.42 * (1 - liftProgress * 0.65)}
        />
      </g>
    )
  }

  if (kind === 'bush') {
    return (
      <g pointerEvents="none" opacity={fadeFactor}>
        <ellipse
          cx={x + 10 * scale + offsetShift * 0.5}
          cy={y + 3.5 * scale}
          rx={20 * scale * spreadFactor}
          ry={8 * scale * spreadFactor}
          transform={`rotate(19 ${x + 10 * scale + offsetShift * 0.5} ${y + 3.5 * scale})`}
          fill="url(#shadowCastSoft)"
          filter="url(#castBlur)"
          opacity="0.5"
        />
        <ellipse cx={x} cy={y - 1} rx={13 * scale} ry={5 * scale} fill="#042112" filter="url(#aoBlur)" opacity={0.38} />
      </g>
    )
  }

  if (kind === 'rock') {
    return (
      <g pointerEvents="none" opacity={fadeFactor}>
        <ellipse
          cx={x + 7 * scale}
          cy={y + 2.5 * scale}
          rx={14 * scale * spreadFactor}
          ry={6 * scale * spreadFactor}
          transform={`rotate(18 ${x + 7 * scale} ${y + 2.5 * scale})`}
          fill="#062b16"
          filter="url(#contactBlur)"
          opacity="0.32"
        />
        <ellipse cx={x} cy={y - 1} rx={10 * scale} ry={3.8 * scale} fill="#03190d" filter="url(#aoBlur)" opacity={0.45} />
      </g>
    )
  }

  return (
    <ellipse
      cx={x + 3}
      cy={y + 1}
      rx={10 * spreadFactor}
      ry={3.8 * spreadFactor}
      fill="#062c17"
      filter="url(#contactBlur)"
      opacity={0.16 * fadeFactor}
      pointerEvents="none"
    />
  )
}

function Weed({ x, y }) {
  return (
    <g>
      <ellipse cx={x + 3} cy={y + 1} rx="9" ry="3.6" fill="#052112" opacity="0.28" filter="url(#aoBlur)" />
      <g stroke="hsl(70,28%,30%)" strokeWidth="1.8" strokeLinecap="round" fill="none">
        <path d={`M${x},${y} q-2,-9 -7,-15`} />
        <path d={`M${x},${y} q0,-10 1,-18`} />
        <path d={`M${x},${y} q3,-8 8,-13`} />
      </g>
    </g>
  )
}

function Butterfly({ x, y, delay }) {
  return (
    <g className="fly" style={{ animationDelay: `-${delay}s` }}>
      <g transform={`translate(${x},${y})`}>
        <ellipse cx="-4" rx="4.5" ry="2.6" transform="rotate(-25 -4 0)" fill="hsl(350,60%,72%)" />
        <ellipse cx="4" rx="4.5" ry="2.6" transform="rotate(25 4 0)" fill="hsl(350,60%,72%)" />
      </g>
    </g>
  )
}

/* Legend icons */
function LegendBloomIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="5" r="3" fill="#097739" />
      <circle cx="14.5" cy="9" r="3" fill="#75b33e" />
      <circle cx="5.5" cy="9" r="3" fill="#75b33e" />
      <circle cx="10" cy="11.5" r="3" fill="#b6f263" />
      <rect x="9" y="13" width="2" height="5" rx="1" fill="#594a36" />
    </svg>
  )
}

function LegendDroopIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" fill="none">
      <path d="M7 17 C7 10, 12 6, 15 9" stroke="#6c6f43" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M15 9 C16 11, 15 13, 13.5 14 C12.5 12.5, 13 10.2, 15 9Z" fill="#9a9368" />
    </svg>
  )
}

function LegendWeedIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" fill="none">
      <path d="M10 17 Q7 11 4 7" stroke="#53653b" strokeWidth="2" strokeLinecap="round" />
      <path d="M10 17 Q10 10 10.5 4" stroke="#53653b" strokeWidth="2" strokeLinecap="round" />
      <path d="M10 17 Q13 11 16 8" stroke="#53653b" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

function LegendDropletIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M10 2.5 C14 7.5 15.5 10.8 15.5 13 C15.5 16 13 18 10 18 C7 18 4.5 16 4.5 13 C4.5 10.8 6 7.5 10 2.5Z"
        fill="#2246c4"
        stroke="#161f18"
        strokeWidth="1.2"
      />
    </svg>
  )
}

function LegendClickIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" fill="none">
      <path
        d="M6.5 3.5 L15 10.5 L11 11.2 L13 16 L10.7 16.9 L8.7 12.1 L5.8 14.3 Z"
        fill="#161f18"
        stroke="#161f18"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/* One SINGLE tree OR bush OR seedling representing each topic directly on the meadow */
function TopicSpecimen({ topic, x, y, index, isNext, isPop, isStageUpgrade, onSelect, liftP }) {
  const r = topic.fresh ?? topic.freshness ?? 0
  const pct = Math.round(r * 100)
  const strengthLabel = Number(topic.strength ?? 2).toFixed(1)

  const isTree = r > 0.6
  const isBush = r > 0.3 && r <= 0.6

  const spriteHref = isTree
    ? TOPIC_TREES[index % TOPIC_TREES.length]
    : isBush
      ? TOPIC_BUSHES[index % TOPIC_BUSHES.length]
      : null

  const spriteHeight = isTree ? 124 + Math.min(28, (topic.strength ?? 2) * 3) : 72

  // Exploded-view vertical lift (straight up cleanly along Y like an architectural diagram)
  const liftY = -liftP * (isTree ? 92 : isBush ? 72 : 58)

  function handleKeyDown(e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelect?.(topic.id)
    }
  }

  // Drooping sapling SVG for weak/forgetting topics (fresh <= 0.30)
  const bend = (1 - r) * 18 * (index % 2 ? 1 : -1)
  const saplingH = 38 + Math.min(18, (topic.strength ?? 2) * 2.5)
  const tx = x + bend
  const ty = y - saplingH * 0.85

  return (
    <g>
      {/* Subtle exploded-view vertical guide line tying lifted specimen back to its tile root */}
      {liftP > 0.04 && (
        <line
          x1={x}
          y1={y}
          x2={x}
          y2={y + liftY}
          stroke="#097739"
          strokeWidth="1"
          strokeDasharray="3 4"
          opacity={Math.min(0.45, liftP * 0.65)}
          pointerEvents="none"
        />
      )}

      {/* Interactive single specimen */}
      <g
        className="pl"
        data-id={topic.id}
        role="button"
        tabIndex={0}
        aria-label={`Teach Bleep ${topic.name}. ${pct}% fresh, strength ${strengthLabel}.`}
        onClick={() => onSelect?.(topic.id)}
        onKeyDown={handleKeyDown}
        style={{
          transform: `translate3d(0, ${liftY}px, 0)`,
          willChange: liftP > 0 ? 'transform' : 'auto',
        }}
      >
        <title>{`${topic.name}: ${pct}% fresh, strength ${strengthLabel}`}</title>

        {isNext && (
          <circle
            className="ring"
            cx={x}
            cy={y - (isTree ? 52 : 28)}
            r={isTree ? 54 : 38}
            fill="url(#gl)"
          />
        )}

        <g
          className={isStageUpgrade ? 'stage-upgrade' : (isPop ? 'pop' : 'grow')}
          style={{ transformOrigin: `${x}px ${y}px`, animationDelay: isStageUpgrade ? '0s' : `${index * 0.07}s` }}
        >
          {spriteHref ? (
            <>
              <IsoSprite href={spriteHref} x={x} y={y} height={spriteHeight} opacity={0.99} />
              {isTree && (
                <RootTuft
                  x={x}
                  y={y - 1}
                  scale={spriteHeight / 145}
                  opacity={Math.max(0, 1 - liftP * 1.4)}
                />
              )}
            </>
          ) : (
            <g>
              <path
                d={`M${x},${y} Q${x + bend * 0.3},${y - saplingH * 0.6} ${tx},${ty}`}
                stroke="#6b6e44"
                strokeWidth="3.2"
                strokeLinecap="round"
                fill="none"
              />
              <g transform={`translate(${tx},${ty}) rotate(${bend * 1.4})`}>
                <path d={LEAF} fill="#8a8f58" transform="rotate(-15) scale(0.9)" />
                <path d={LEAF} fill="#727745" transform="rotate(140) scale(0.75)" />
              </g>
            </g>
          )}
        </g>

        {isNext && (
          <g transform={`translate(${x}, ${y - (isTree ? spriteHeight * 0.86 : isBush ? 66 : saplingH + 14)})`}>
            <path
              className="bob"
              d="M0,-10 C6,-3 7,1 0,6 C-7,1 -6,-3 0,-10Z"
              fill="#2246c4"
              stroke="#0f172a"
              strokeWidth="1.15"
              filter="url(#pillShadow)"
            />
          </g>
        )}
      </g>
    </g>
  )
}

/* Dedicated top-most glass pill label layer — outer static <g>, inner animated <g> */
function PlantLabel({ topic, x, y, isNext, onSelect, liftP }) {
  const r = topic.fresh ?? topic.freshness ?? 0
  const pct = Math.round(r * 100)
  const labelText = topic.name.length > 12 ? `${topic.name.slice(0, 11)}…` : topic.name
  const dotColor = r > 0.6 ? '#1f7a49' : r > 0.3 ? '#a67617' : '#a8382e'
  const pillW = Math.max(66, Math.min(92, labelText.length * 4.0 + 30))
  const pillH = 15
  const px = x
  const py = y + 3

  const liftY = -liftP * 112

  return (
    <g transform={`translate(${px}, ${py})`}>
      <g
        className="plant-label-pill"
        role="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => onSelect?.(topic.id)}
        style={{
          cursor: 'pointer',
          transform: `translate3d(0, ${liftY}px, 0)`,
          opacity: Math.max(0.18, 0.84 - Math.max(0, liftP - 0.65) / 0.35),
          willChange: liftP > 0 ? 'transform, opacity' : 'auto',
        }}
      >
        <line x1="0" y1="-3" x2="0" y2="0" stroke={dotColor} strokeWidth="0.9" opacity="0.55" />
        <circle cx="0" cy="-3" r="1.4" fill={dotColor} opacity="0.6" />
        <rect
          x={-pillW / 2}
          y="0"
          width={pillW}
          height={pillH}
          rx="7.5"
          fill="rgba(255, 255, 255, 0.65)"
          stroke={isNext ? 'rgba(34, 70, 196, 0.55)' : 'rgba(9, 119, 57, 0.16)'}
          strokeWidth={isNext ? '1' : '0.65'}
        />
        <circle cx={-pillW / 2 + 7} cy={pillH / 2} r="2" fill={dotColor} opacity="0.8" />
        <text
          x={-pillW / 2 + 12}
          y={pillH / 2 + 2.2}
          textAnchor="start"
          fontSize="6.7"
          fontWeight="500"
          fill="rgba(22, 31, 24, 0.78)"
          fontFamily="var(--font-body)"
        >
          {labelText}
        </text>
        <text
          x={pillW / 2 - 5.5}
          y={pillH / 2 + 2.2}
          textAnchor="end"
          fontSize="6.2"
          fontWeight="600"
          fill={dotColor}
          opacity="0.85"
          fontFamily="var(--font-body)"
        >
          {`${pct}%`}
        </text>
      </g>
    </g>
  )
}

export default function GardenScene({ data, popId = null, stageTransition = null, highlightNext = false, pure = false, onPlant }) {
  const trackRef = useRef(null)
  const prevWeedSpotsRef = useRef([])
  const [exitingWeeds, setExitingWeeds] = useState([])
  const scrollP = useScrollDisassembly(trackRef, pure)

  const subjects = data?.subjects || []
  const [assembled, setAssembled] = useState(false)
  useEffect(() => {
    setAssembled(false)
    const id = window.requestAnimationFrame(() => {
      const t = window.setTimeout(() => setAssembled(true), 60)
      return () => window.clearTimeout(t)
    })
    return () => window.cancelAnimationFrame(id)
  }, [])
  const health = data?.health ?? 1
  const tier = health > 0.66 ? 0 : health > 0.4 ? 1 : 2
  const nextId = data?.next?.id ?? null

  const originX = 400
  const originY = 90
  const viewHeight = 540

  const rows = GROUND_GRID.length
  const cols = GROUND_GRID[0].length
  const centerR = (rows - 1) / 2
  const centerC = (cols - 1) / 2

  const topPt = isoToScreen(0, 0, originX, originY)
  const rightPt = isoToScreen(cols, 0, originX, originY)
  const botPt = isoToScreen(cols, rows, originX, originY)
  const leftPt = isoToScreen(0, rows, originX, originY)
  const diamondPoints = `${topPt.x},${topPt.y} ${rightPt.x},${rightPt.y} ${botPt.x},${botPt.y} ${leftPt.x},${leftPt.y}`
  const slabDepth = 33
  const leftCliffPts = `${leftPt.x},${leftPt.y} ${botPt.x},${botPt.y} ${botPt.x},${botPt.y + slabDepth} ${leftPt.x},${leftPt.y + slabDepth}`
  const rightCliffPts = `${botPt.x},${botPt.y} ${rightPt.x},${rightPt.y} ${rightPt.x},${rightPt.y + slabDepth} ${botPt.x},${botPt.y + slabDepth}`

  // Clean architectural exploded-view waves
  const globalOverlayOpacity = Math.max(0, 1 - rangeProgress(scrollP, 0.22, 0.5))

  const tiles = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const { x, y } = isoToScreen(c, r, originX, originY)
      const isLeftEdge = r === rows - 1
      const isRightEdge = c === cols - 1
      const distNorm = (Math.abs(r - centerR) + Math.abs(c - centerC)) / (centerR + centerC)
      const tStart = 0.28 + (1 - distNorm) * 0.24
      const tEnd = Math.min(0.95, tStart + 0.34)
      const tp = rangeProgress(scrollP, tStart, tEnd)

      const dirX = c - centerC
      const dirY = r - centerR
      // Crisp aligned isometric explosion outward (zero chaotic tumbling!)
      const tx = (dirX - dirY) * 20 * tp
      const ty = (dirX + dirY) * 11 * tp

      const cp = rangeProgress(scrollP, 0.36, 0.88)
      const cliffTy = ty + cp * 68

      tiles.push({ r, c, x, y, name: GROUND_GRID[r][c], isLeftEdge, isRightEdge, tp, tx, ty, cp, cliffTy })
    }
  }

  // Strictly 1 tree / bush / sapling per topic!
  const plants = []
  let totalLate = 0
  subjects.forEach((subj, si) => {
    totalLate += subj.late ?? subj.overdue_count ?? 0
    const hue = HUE[si % HUE.length]
    ;(subj.topics || []).forEach((topic) => {
      plants.push({ topic, hue })
    })
  })

  const sortedPlants = plants
    .slice(0, PLANT_SLOTS.length)
    .map((entry, idx) => ({ ...entry, slot: PLANT_SLOTS[idx], idx }))
    .sort((a, b) => a.slot.col + a.slot.row - (b.slot.col + b.slot.row))

  const sortedAccents = GROUND_ACCENTS.slice().sort((a, b) => a.col + a.row - (b.col + b.row))

  const weedSpots = [
    { col: 0.75, row: 4.85 },
    { col: 1.35, row: 5.15 },
    { col: 4.85, row: 4.65 },
    { col: 3.65, row: 5.2 },
  ].slice(0, Math.min(4, totalLate))

  useEffect(() => {
    const prev = prevWeedSpotsRef.current
    if (prev.length > weedSpots.length) {
      const removed = prev.slice(weedSpots.length)
      setExitingWeeds(removed)
      const t = setTimeout(() => setExitingWeeds([]), 650)
      prevWeedSpotsRef.current = weedSpots
      return () => clearTimeout(t)
    }
    prevWeedSpotsRef.current = weedSpots
  }, [totalLate])

  const gardenMarkup = (
    <figure className="garden-figure">
      <div className="scene">
        <svg
          viewBox={`0 0 800 ${viewHeight}`}
          role="img"
          aria-label="Your floating isometric study garden. Each tree or plant represents one topic."
        >
          <defs>
            <clipPath id="meadowClip">
              <polygon points={diamondPoints} />
            </clipPath>
            <radialGradient id="gl">
              <stop offset="0" stopColor="#b6f263" stopOpacity=".85" />
              <stop offset="1" stopColor="#b6f263" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="shadowCastSoft" cx="42%" cy="50%" r="58%">
              <stop offset="0%" stopColor="#052613" stopOpacity="0.48" />
              <stop offset="55%" stopColor="#073219" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#073219" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="sunWash" x1="12%" y1="5%" x2="88%" y2="95%">
              <stop offset="0%" stopColor="#fffde0" stopOpacity="0.22" />
              <stop offset="42%" stopColor="#d9f99d" stopOpacity="0.05" />
              <stop offset="100%" stopColor="#052e16" stopOpacity="0.12" />
            </linearGradient>
            <linearGradient id="leftCliffShade" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#b6f263" stopOpacity="0.07" />
              <stop offset="100%" stopColor="#052414" stopOpacity="0.2" />
            </linearGradient>
            <linearGradient id="rightCliffShade" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#052815" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#03170c" stopOpacity="0.42" />
            </linearGradient>
            <filter id="castBlur" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="5" />
            </filter>
            <filter id="contactBlur" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="2.4" />
            </filter>
            <filter id="aoBlur" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="1.4" />
            </filter>
            <filter id="slabShadowFar" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="14" />
            </filter>
            <filter id="slabShadowNear" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="5.5" />
            </filter>
            <filter id="pillShadow" x="-30%" y="-30%" width="160%" height="180%">
              <feDropShadow dx="0" dy="3" stdDeviation="3.5" floodColor="#062111" floodOpacity="0.16" />
            </filter>
          </defs>

          {tier === 0 && (
            <>
              <Butterfly x={290} y={125} delay={0} />
              <Butterfly x={535} y={140} delay={3} />
            </>
          )}

          {/* Layer 0: Soft floating slab drop shadow */}
          <g pointerEvents="none" opacity={globalOverlayOpacity}>
            <polygon
              points={`${leftPt.x + 12},${leftPt.y + slabDepth + 12} ${botPt.x + 12},${botPt.y + slabDepth + 14} ${rightPt.x + 10},${rightPt.y + slabDepth + 10} ${topPt.x + 10},${topPt.y + slabDepth + 8}`}
              fill="rgba(9, 46, 26, 0.12)"
              filter="url(#slabShadowFar)"
            />
            <polygon
              points={`${leftPt.x + 4},${leftPt.y + slabDepth + 5} ${botPt.x + 4},${botPt.y + slabDepth + 6} ${rightPt.x + 4},${rightPt.y + slabDepth + 5} ${topPt.x + 4},${topPt.y + slabDepth + 3}`}
              fill="rgba(6, 30, 17, 0.14)"
              filter="url(#slabShadowNear)"
            />
          </g>

          {/* Layer 1: Exploded isometric soil cliff bases */}
          <g>
            {tiles.map((t) => (
              <g
                key={`cliff-${t.r}-${t.c}`}
                style={{
                  opacity: assembled ? 1 : 0,
                  transform: assembled ? 'translateY(0px)' : 'translateY(115px)',
                  transition: `transform 0.78s cubic-bezier(0.34, 1.56, 0.64, 1) ${(t.r + t.c) * 65}ms, opacity 0.42s ease ${(t.r + t.c) * 65}ms`,
                }}
              >
                {t.isLeftEdge && (
                  <image
                    href={tileUrl('side_soil_left')}
                    x={t.x - TILE_W / 2}
                    y={t.y}
                    width={TILE_W}
                    height={CLIFF_H}
                    style={{
                      transform: `translate3d(${t.tx}px, ${t.cliffTy}px, 0)`,
                      opacity: Math.max(0.25, 1 - t.cp * 0.55),
                      willChange: scrollP > 0 ? 'transform, opacity' : 'auto',
                    }}
                  />
                )}
                {t.isRightEdge && (
                  <image
                    href={tileUrl('side_soil_right')}
                    x={t.x - TILE_W / 2}
                    y={t.y}
                    width={TILE_W}
                    height={CLIFF_H}
                    style={{
                      transform: `translate3d(${t.tx}px, ${t.cliffTy}px, 0)`,
                      opacity: Math.max(0.25, 1 - t.cp * 0.55),
                      willChange: scrollP > 0 ? 'transform, opacity' : 'auto',
                    }}
                  />
                )}
              </g>
            ))}
          </g>

          {/* Layer 2: Exploded isometric grass diamond tiles (float up & assemble on load) */}
          <g>
            {tiles.map((t) => (
              <g
                key={`tile-${t.r}-${t.c}`}
                style={{
                  opacity: assembled ? 1 : 0,
                  transform: assembled ? 'translateY(0px)' : 'translateY(115px)',
                  transition: `transform 0.78s cubic-bezier(0.34, 1.56, 0.64, 1) ${(t.r + t.c) * 65}ms, opacity 0.42s ease ${(t.r + t.c) * 65}ms`,
                }}
              >
                <image
                  href={tileUrl(t.name)}
                  x={t.x - TILE_W / 2}
                  y={t.y}
                  width={TILE_W}
                  height={TILE_H}
                  style={{
                    transform: `translate3d(${t.tx}px, ${t.ty}px, 0)`,
                    willChange: scrollP > 0 ? 'transform' : 'auto',
                  }}
                />
              </g>
            ))}
          </g>

          {/* 3D bevel cliff shading + sunlight wash (assembled state) */}
          <g className="garden-overlay-fade" pointerEvents="none" opacity={globalOverlayOpacity}>
            <polygon points={leftCliffPts} fill="url(#leftCliffShade)" />
            <polygon points={rightCliffPts} fill="url(#rightCliffShade)" />
            <line x1={topPt.x} y1={topPt.y + 0.5} x2={leftPt.x} y2={leftPt.y + 0.5} stroke="#eaffc2" strokeWidth="1.4" strokeOpacity="0.65" />
            <line x1={leftPt.x} y1={leftPt.y + 0.5} x2={botPt.x} y2={botPt.y + 0.5} stroke="#d6f89c" strokeWidth="1.2" strokeOpacity="0.55" />
            <polygon points={diamondPoints} fill="url(#sunWash)" />
          </g>

          {/* Grounded directional shadows clipped to the grass meadow */}
          <g clipPath="url(#meadowClip)" pointerEvents="none" opacity={globalOverlayOpacity}>
            {sortedAccents.map((item, idx) => {
              const { x, y } = isoToScreen(item.col, item.row, originX, originY)
              return (
                <GroundShadow
                  key={`ash-${idx}`}
                  x={x}
                  y={y + TILE_H / 2}
                  kind={item.kind}
                  height={item.height}
                  liftProgress={rangeProgress(scrollP, 0.12 + idx * 0.03, 0.52)}
                />
              )
            })}
            {sortedPlants.map(({ topic, slot, idx }, orderIdx) => {
              const { x, y } = isoToScreen(slot.col, slot.row, originX, originY)
              const r = topic.fresh ?? topic.freshness ?? 0
              const kind = r > 0.6 ? 'tree' : r > 0.3 ? 'bush' : 'small'
              const h = kind === 'tree' ? 124 + Math.min(28, (topic.strength ?? 2) * 3) : 72
              return (
                <GroundShadow
                  key={`psh-${idx}`}
                  x={x}
                  y={y + TILE_H / 2}
                  kind={kind}
                  height={h}
                  liftProgress={rangeProgress(scrollP, 0.06 + orderIdx * 0.035, 0.48)}
                />
              )
            })}
          </g>

          {/* Minimal ground accents (rocks, daisies, grass tufts — NO extra fake trees!) */}
          <g pointerEvents="none">
            {sortedAccents.map((item, idx) => {
              const { x, y } = isoToScreen(item.col, item.row, originX, originY)
              const ap = rangeProgress(scrollP, 0.16 + idx * 0.03, 0.58)
              return (
                <g
                  key={`acc-${idx}`}
                  style={{
                    opacity: assembled ? 1 : 0,
                    transform: assembled ? 'translateY(0px)' : 'translateY(48px)',
                    transition: `transform 0.62s cubic-bezier(0.34, 1.68, 0.64, 1) ${520 + idx * 65}ms, opacity 0.35s ease ${520 + idx * 65}ms`,
                  }}
                >
                  <g
                    style={{
                      transform: `translate3d(0, ${-36 * ap}px, 0)`,
                      willChange: scrollP > 0 ? 'transform' : 'auto',
                    }}
                  >
                    <IsoSprite href={item.href} x={x} y={y + TILE_H / 2} height={item.height} opacity={0.96} />
                  </g>
                </g>
              )
            })}
          </g>

          {/* Overdue weeds + short exit animation when a task is completed */}
          {exitingWeeds.map((spot, wi) => {
            const { x, y } = isoToScreen(spot.col, spot.row, originX, originY)
            return (
              <g key={`weed-exit-${wi}`} className="weed-exit" style={{ transformOrigin: `${x}px ${y + TILE_H / 2}px` }}>
                <Weed x={x} y={y + TILE_H / 2} />
              </g>
            )
          })}
          {weedSpots.map((spot, wi) => {
            const { x, y } = isoToScreen(spot.col, spot.row, originX, originY)
            const wp = rangeProgress(scrollP, 0.18 + wi * 0.035, 0.56)
            return (
              <g key={`weed-${wi}`} style={{ transform: `translate3d(0, ${-42 * wp}px, 0)` }}>
                <Weed x={x} y={y + TILE_H / 2} />
              </g>
            )
          })}

          {!pure && plants.length === 0 && (
            <g opacity={Math.max(0, 1 - rangeProgress(scrollP, 0.05, 0.28))}>
              <rect x="215" y="255" width="370" height="42" rx="21" fill="#ffffff" stroke="#097739" strokeWidth="1.2" filter="url(#pillShadow)" />
              <text x="400" y="281" textAnchor="middle" fontSize="13.5" fontWeight="700" fill="#161f18" fontFamily="var(--font-body)">
                Add a subject and a topic to plant your first tree.
              </text>
            </g>
          )}

          {/* Layer 3: Single tree/bush/plant per topic (elevated cleanly on scroll) */}
          {sortedPlants.map(({ topic, slot, idx }, orderIdx) => {
            const { x, y } = isoToScreen(slot.col, slot.row, originX, originY)
            const fresh = topic.fresh ?? topic.freshness ?? 0
            const isNext = topic.id === nextId && (highlightNext || fresh < 0.7)
            const liftP = rangeProgress(scrollP, 0.04 + orderIdx * 0.035, 0.56 + orderIdx * 0.03)
            return (
              <TopicSpecimen
                key={topic.id}
                topic={topic}
                x={x}
                y={y + TILE_H / 2}
                index={idx}
                isNext={isNext}
                isPop={popId === topic.id}
                isStageUpgrade={stageTransition?.topicId === topic.id}
                onSelect={onPlant}
                liftP={liftP}
              />
            )
          })}

          {/* Layer 4: Dedicated top-most glass pill labels */}
          {sortedPlants.map(({ topic, slot }, orderIdx) => {
            const { x, y } = isoToScreen(slot.col, slot.row, originX, originY)
            const fresh = topic.fresh ?? topic.freshness ?? 0
            const isNext = topic.id === nextId && (highlightNext || fresh < 0.7)
            const liftP = rangeProgress(scrollP, 0.0 + orderIdx * 0.03, 0.48 + orderIdx * 0.03)
            return (
              <PlantLabel
                key={`lbl-${topic.id}`}
                topic={topic}
                x={x}
                y={y + TILE_H / 2}
                isNext={isNext}
                onSelect={onPlant}
                liftP={liftP}
              />
            )
          })}
        </svg>
      </div>

      {!pure && (
        <figcaption className="garden-caption" style={{ opacity: Math.max(0, 1 - rangeProgress(scrollP, 0.04, 0.28)) }}>
          <ul className="garden-legend" aria-label="Garden legend">
            <li className="legend-item">
              <LegendClickIcon />
              <span>Tap to teach</span>
            </li>
            <li className="legend-item">
              <LegendBloomIcon />
              <span>Tree = remembered</span>
            </li>
            <li className="legend-item">
              <LegendDroopIcon />
              <span>Sapling = forgetting</span>
            </li>
            <li className="legend-item">
              <LegendWeedIcon />
              <span>Weeds = overdue</span>
            </li>
            <li className="legend-item">
              <LegendDropletIcon />
              <span>Study next</span>
            </li>
          </ul>
        </figcaption>
      )}
    </figure>
  )

  if (pure) {
    return (
      <div ref={trackRef} className="garden-scroll-track">
        <div className="garden-scroll-sticky">{gardenMarkup}</div>
      </div>
    )
  }

  return (
    <div ref={trackRef} className="garden-scroll-inline">
      {gardenMarkup}
    </div>
  )
}
