import React from 'react'

const HUE = [350, 38, 265, 15, 205]
const LEAF = 'M0,0 C6,-7 17,-7 25,0 C17,6 6,6 0,0Z'

const TILE_W = 128
const TILE_H = 64
const CLIFF_H = 88 // 176 * (128 / 256)

const GROUND_GRID = [
  ['dark_flowers', 'grass_tufts', 'grass_clover', 'mid_on_light_1111', 'grass_flowers', 'grass_tufts'],
  ['grass_clover', 'mid_on_light_1111', 'light_flowers', 'grass_patch', 'mid_on_light_1111', 'grass_clover'],
  ['grass_flowers', 'light_clover', 'grass_tufts', 'mid_on_light_1111', 'light_flowers', 'grass_pebbles'],
  ['mid_on_light_1111', 'grass_patch', 'mid_on_light_1111', 'grass_flowers', 'grass_clover', 'mid_on_light_1111'],
  ['grass_pebbles', 'grass_flowers', 'light_flowers', 'grass_tufts', 'mid_on_light_1111', 'dark_tufts'],
  ['dark_tufts', 'grass_clover', 'mid_on_light_1111', 'grass_pebbles', 'grass_flowers', 'grass_clover'],
]

// Well-spaced isometric coordinates directly on the open meadow
const PLANT_SLOTS = [
  { col: 2.0, row: 2.25 },
  { col: 3.15, row: 1.95 },
  { col: 4.15, row: 2.45 },
  { col: 1.45, row: 3.25 },
  { col: 2.8, row: 3.05 },
  { col: 3.85, row: 3.45 },
  { col: 2.35, row: 4.15 },
  { col: 1.15, row: 2.35 },
  { col: 4.55, row: 3.1 },
  { col: 3.4, row: 4.25 },
  { col: 1.85, row: 4.55 },
  { col: 4.15, row: 4.35 },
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

function IsoSprite({ href, x, y, height, opacity = 1, className = '', style }) {
  const width = height * (480 / 600)
  const drawX = x - width / 2
  const drawY = y - height * (584 / 600)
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

function Flower({ hue, scale }) {
  const outer = Array.from({ length: 8 }, (_, a) => (
    <ellipse
      key={`o-${a}`}
      cy="-7"
      rx="3.4"
      ry="7.5"
      transform={`rotate(${a * 45})`}
      fill={`hsl(${hue},52%,70%)`}
    />
  ))
  const inner = Array.from({ length: 6 }, (_, a) => (
    <ellipse
      key={`i-${a}`}
      cy="-4"
      rx="2.6"
      ry="4.8"
      transform={`rotate(${a * 60 + 20})`}
      fill={`hsl(${hue},60%,82%)`}
    />
  ))
  return (
    <g transform={`scale(${scale})`}>
      {outer}
      {inner}
      <circle r="3" fill="#e3b04b" />
    </g>
  )
}

function Weed({ x, y }) {
  return (
    <g stroke="hsl(70,26%,32%)" strokeWidth="1.7" strokeLinecap="round" fill="none">
      <path d={`M${x},${y} q-2,-9 -7,-15`} />
      <path d={`M${x},${y} q0,-10 1,-18`} />
      <path d={`M${x},${y} q3,-8 8,-13`} />
    </g>
  )
}

function Butterfly({ x, y, delay }) {
  return (
    <g className="fly" style={{ animationDelay: `-${delay}s` }}>
      <g transform={`translate(${x},${y})`}>
        <ellipse cx="-4" rx="4.5" ry="2.6" transform="rotate(-25 -4 0)" fill="hsl(350,55%,72%)" />
        <ellipse cx="4" rx="4.5" ry="2.6" transform="rotate(25 4 0)" fill="hsl(350,55%,72%)" />
      </g>
    </g>
  )
}

/* Crisp icons matching the exact visual elements inside the isometric garden */
function LegendBloomIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="5" r="3" fill="#c09be8" />
      <circle cx="14.5" cy="9" r="3" fill="#c09be8" />
      <circle cx="5.5" cy="9" r="3" fill="#c09be8" />
      <circle cx="12.5" cy="14" r="3" fill="#d3b6f0" />
      <circle cx="7.5" cy="14" r="3" fill="#d3b6f0" />
      <circle cx="10" cy="9.5" r="2.6" fill="#e3b04b" />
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

function Plant({ topic, x, y, hue, index, isNext, isPop, hideLabel = false, onSelect }) {
  const r = topic.fresh ?? topic.freshness ?? 0
  const st = Math.min(topic.strength ?? 2, 12)
  const size = 44 + st * 6
  const dir = index % 2 ? 1 : -1
  const bend = (1 - r) * size * 0.45 * dir
  const tx = x + bend
  const ty = y - size * (1 - (1 - r) * 0.24)
  const hu = 40 + r * 100
  const col = `hsl(${hu},${24 + r * 14}%,${r < 0.15 ? 36 : 31 + r * 6}%)`
  const lc = `hsl(${hu},${28 + r * 16}%,${r < 0.15 ? 42 : 36 + r * 10}%)`

  const bz = (s) => [
    (1 - s) * (1 - s) * x + 2 * (1 - s) * s * (x + bend * 0.3) + s * s * tx,
    (1 - s) * (1 - s) * y + 2 * (1 - s) * s * (y - size * 0.65) + s * s * ty,
  ]

  const leafCount = r < 0.15 ? 0 : 2 + Math.min(4, Math.floor((topic.strength ?? 2) / 3))
  const leaves = Array.from({ length: leafCount }, (_, j) => {
    const [px, py] = bz(((j + 1) / (leafCount + 1)) * 0.85 + 0.1)
    const ra = -35 + (1 - r) * 95
    const ang = j % 2 ? 180 - ra : ra
    return (
      <g key={j} transform={`translate(${px},${py}) rotate(${ang}) scale(${0.75 + 0.48 * r})`}>
        <path d={LEAF} fill={lc} />
        <path d="M2,0 L21,0" stroke="#fff" strokeOpacity=".35" strokeWidth=".8" />
      </g>
    )
  })

  const pct = Math.round(r * 100)
  const strengthLabel = Number(topic.strength ?? 2).toFixed(1)
  const shortName = topic.name.length > 15 ? `${topic.name.slice(0, 14)}…` : topic.name
  const dotColor = r > 0.6 ? '#097739' : r > 0.35 ? '#b57900' : '#a12626'

  function handleKeyDown(e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelect?.(topic.id)
    }
  }

  return (
    <g
      className="pl"
      data-id={topic.id}
      role="button"
      tabIndex={0}
      aria-label={`Teach Bleep ${topic.name}. ${pct}% fresh, strength ${strengthLabel}.`}
      onClick={() => onSelect?.(topic.id)}
      onKeyDown={handleKeyDown}
    >
      <title>{`${topic.name}: ${pct}% fresh, strength ${strengthLabel}`}</title>
      {isNext && (
        <circle className="ring" cx={x} cy={y - size / 2} r={size / 2 + 24} fill="url(#gl)" />
      )}
      <rect x={x - 36} y={y - size - 32} width="72" height={size + 62} fill="transparent" />
      <g
        className={isPop ? 'pop' : 'grow'}
        style={{ transformOrigin: `${x}px ${y}px`, animationDelay: `${index * 0.08}s` }}
      >
        <g
          className="sw"
          style={{
            transformOrigin: `${x}px ${y}px`,
            '--a': `${(0.5 + r * 2).toFixed(1)}deg`,
            animationDelay: `-${index * 1.1}s`,
          }}
        >
          <path
            d={`M${x},${y} Q${x + bend * 0.3},${y - size * 0.65} ${tx},${ty}`}
            stroke={col}
            strokeWidth={2.2 + st * 0.13}
            fill="none"
            strokeLinecap="round"
          />
          {leaves}
          {r > 0.6 ? (
            <g transform={`translate(${tx},${ty})`}>
              <Flower hue={hue} scale={0.75 + (0.48 * (r - 0.6)) / 0.4} />
            </g>
          ) : r > 0.4 ? (
            <g transform={`translate(${tx},${ty}) rotate(${bend * 0.5})`}>
              <path d="M0,0 C-5,-4 -4,-12 0,-17 C4,-12 5,-4 0,0Z" fill={`hsl(${hue},48%,62%)`} />
              <path d="M-3,0 Q0,-6 3,0Z" fill={lc} />
            </g>
          ) : r > 0.15 ? (
            <g transform={`translate(${tx},${ty}) rotate(160)`}>
              <path d="M0,0 C-5,-4 -4,-11 0,-14 C4,-11 5,-4 0,0Z" fill={`hsl(${hue},14%,60%)`} />
            </g>
          ) : null}
        </g>
      </g>

      {isNext && (
        <g transform={`translate(${tx},${ty - 26})`}>
          <path
            className="bob"
            d="M0,-10 C6,-3 7,1 0,6 C-7,1 -6,-3 0,-10Z"
            fill="#2246c4"
            stroke="#161f18"
            strokeWidth="1.2"
          />
        </g>
      )}

      {/* Compact floating pill with health dot */}
      {!hideLabel && (
      <g transform={`translate(${x}, ${y + 10})`}>
        <rect
          x="-46"
          y="0"
          width="92"
          height="24"
          rx="12"
          fill="#ffffff"
          stroke={isNext ? '#2246c4' : '#161f18'}
          strokeWidth={isNext ? '1.6' : '1.15'}
          opacity="0.97"
        />
        <circle cx="-35" cy="12" r="3" fill={dotColor} />
        <text
          x="3"
          y="11"
          textAnchor="middle"
          fontSize="8.3"
          fontWeight="700"
          fill="#161f18"
        >
          {shortName}
        </text>
        <text
          x="3"
          y="20"
          textAnchor="middle"
          fontSize="7.4"
          fontWeight="600"
          fill="#3d4b40"
        >
          {`${pct}%`}
        </text>
      </g>
      )}
    </g>
  )
}

function IsometricMeadow({ originX, originY }) {
  const rows = GROUND_GRID.length
  const cols = GROUND_GRID[0].length

  const tiles = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const { x, y } = isoToScreen(c, r, originX, originY)
      const isLeftEdge = r === rows - 1
      const isRightEdge = c === cols - 1
      tiles.push({ r, c, x, y, name: GROUND_GRID[r][c], isLeftEdge, isRightEdge })
    }
  }

  const scenery = [
    { href: '/tiles/trees/01_oak.png', col: 0.45, row: 0.55, height: 156 },
    { href: '/tiles/trees/07_blossom.png', col: 2.3, row: 0.25, height: 144 },
    { href: '/tiles/trees/02_pine.png', col: 4.5, row: 0.35, height: 158 },
    { href: '/tiles/trees/06_birch.png', col: 5.5, row: 1.55, height: 138 },
    { href: '/tiles/trees/09_bonsai.png', col: 0.3, row: 2.9, height: 108 },
    { href: '/tiles/trees/04_willow.png', col: 5.4, row: 3.3, height: 132 },
    { href: '/tiles/bushes/03_flowering.png', col: 1.35, row: 0.85, height: 76 },
    { href: '/tiles/bushes/01_round.png', col: 3.65, row: 0.72, height: 72 },
    { href: '/tiles/bushes/02_wide.png', col: 4.95, row: 2.25, height: 76 },
    { href: '/tiles/bushes/03_flowering.png', col: 0.85, row: 4.15, height: 70 },
    { href: '/tiles/props/rock_medium.png', col: 0.55, row: 1.75, height: 64 },
    { href: '/tiles/props/rock_small.png', col: 5.1, row: 0.9, height: 50 },
    { href: '/tiles/props/flower_patch.png', col: 1.85, row: 1.35, height: 58 },
    { href: '/tiles/props/daisy_tall.png', col: 3.1, row: 1.25, height: 70 },
    { href: '/tiles/props/daisy_short.png', col: 4.15, row: 1.35, height: 62 },
    { href: '/tiles/props/tall_grass.png', col: 2.9, row: 5.1, height: 64 },
    { href: '/tiles/props/flower_patch.png', col: 4.35, row: 5.0, height: 58 },
  ]

  return (
    <g>
      {/* Layered isometric grass diamond tiles (no bottom shadow bump) */}
      <g>
        {tiles.map((t) => (
          <g key={`${t.r}-${t.c}`}>
            {t.isLeftEdge && (
              <image
                href={tileUrl('side_soil_left')}
                x={t.x - TILE_W / 2}
                y={t.y}
                width={TILE_W}
                height={CLIFF_H}
              />
            )}
            {t.isRightEdge && (
              <image
                href={tileUrl('side_soil_right')}
                x={t.x - TILE_W / 2}
                y={t.y}
                width={TILE_W}
                height={CLIFF_H}
              />
            )}
            <image
              href={tileUrl(t.name)}
              x={t.x - TILE_W / 2}
              y={t.y}
              width={TILE_W}
              height={TILE_H}
            />
          </g>
        ))}
      </g>

      <g pointerEvents="none">
        {scenery
          .slice()
          .sort((a, b) => a.col + a.row - (b.col + b.row))
          .map((item, idx) => {
            const { x, y } = isoToScreen(item.col, item.row, originX, originY)
            return (
              <IsoSprite
                key={idx}
                href={item.href}
                x={x}
                y={y + TILE_H / 2}
                height={item.height}
                opacity={0.97}
              />
            )
          })}
      </g>
    </g>
  )
}

export default function GardenScene({ data, popId = null, highlightNext = false, pure = false, onPlant }) {
  const subjects = data?.subjects || []
  const health = data?.health ?? 1
  const tier = health > 0.66 ? 0 : health > 0.4 ? 1 : 2
  const nextId = data?.next?.id ?? null

  const originX = 400
  const originY = 82
  const viewHeight = 515

  const plants = []
  let totalLate = 0
  subjects.forEach((subj, si) => {
    totalLate += subj.late ?? subj.overdue_count ?? 0
    const hue = HUE[si % HUE.length]
    ;(subj.topics || []).forEach((topic) => {
      plants.push({ topic, hue })
    })
  })

  const weedSpots = [
    { col: 0.75, row: 4.7 },
    { col: 1.3, row: 5.05 },
    { col: 4.85, row: 4.55 },
    { col: 3.7, row: 5.15 },
  ].slice(0, Math.min(4, totalLate))

  return (
    <figure className="garden-figure">
      <div className="scene">
        <svg
          viewBox={`0 0 800 ${viewHeight}`}
          role="img"
          aria-label="Your floating isometric study garden. Each plant represents a topic planted directly on the meadow."
        >
          <defs>
            <radialGradient id="gl">
              <stop offset="0" stopColor="#b6f263" stopOpacity=".85" />
              <stop offset="1" stopColor="#b6f263" stopOpacity="0" />
            </radialGradient>
          </defs>

          {tier === 0 && (
            <>
              <Butterfly x={290} y={125} delay={0} />
              <Butterfly x={535} y={140} delay={3} />
            </>
          )}

          <IsometricMeadow originX={originX} originY={originY} />

          {weedSpots.map((spot, wi) => {
            const { x, y } = isoToScreen(spot.col, spot.row, originX, originY)
            return <Weed key={wi} x={x} y={y + TILE_H / 2} />
          })}

          {!pure && plants.length === 0 && (
            <g>
              <rect
                x="215"
                y="255"
                width="370"
                height="42"
                rx="21"
                fill="#ffffff"
                stroke="#161f18"
                strokeWidth="1.5"
              />
              <text
                x="400"
                y="281"
                textAnchor="middle"
                fontSize="13.5"
                fontWeight="700"
                fill="#161f18"
                fontFamily="var(--font-body)"
              >
                Add a subject and a topic to plant your first seed.
              </text>
            </g>
          )}

          {plants
            .slice(0, PLANT_SLOTS.length)
            .map((entry, idx) => ({ ...entry, slot: PLANT_SLOTS[idx], idx }))
            .sort((a, b) => a.slot.col + a.slot.row - (b.slot.col + b.slot.row))
            .map(({ topic, hue, slot, idx }) => {
              const { x, y } = isoToScreen(slot.col, slot.row, originX, originY)
              const fresh = topic.fresh ?? topic.freshness ?? 0
              const isNext = topic.id === nextId && (highlightNext || fresh < 0.7)
              return (
                <Plant
                  key={topic.id}
                  topic={topic}
                  x={x}
                  y={y + TILE_H / 2}
                  hue={hue}
                  index={idx}
                  isNext={isNext}
                  isPop={popId === topic.id}
                  hideLabel={pure}
                  onSelect={onPlant}
                />
              )
            })}
        </svg>
      </div>

      {!pure && (
      <figcaption className="garden-caption">
        <ul className="garden-legend" aria-label="Garden legend">
          <li className="legend-item">
            <LegendClickIcon />
            <span>Tap plant to teach</span>
          </li>
          <li className="legend-item">
            <LegendBloomIcon />
            <span>Bloom = remembered</span>
          </li>
          <li className="legend-item">
            <LegendDroopIcon />
            <span>Drooping = forgetting</span>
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
}
