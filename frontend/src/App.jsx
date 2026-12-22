import { startBackgroundSync } from './sync'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import GardenScene from './components/GardenScene'
import PhotoCropperModal from './components/PhotoCropperModal'
import BleepAssistant from './components/BleepAssistant'
import NestedWorkTree from './components/NestedWorkTree'
import { ECOSYSTEM_EVENT } from './ecosystem'

const ALL_ROUTES = [
  { id: 'today', path: '/', label: 'Today' },
  { id: 'garden', path: '/garden', label: 'Garden' },
  { id: 'focus', path: '/focus', label: 'Focus' },
  { id: 'teach', path: '/teach', label: 'Teach' },
  { id: 'progress', path: '/progress', label: 'Progress' },
  { id: 'subjects', path: '/subjects', label: 'Subjects' },
  { id: 'work', path: '/work', label: 'My work' },
  { id: 'ranking', path: '/ranking', label: 'Ranking' },
  { id: 'notifications', path: '/notifications', label: 'Notifications' },
  { id: 'settings', path: '/settings', label: 'Settings' },
]

const PRIMARY_NAV_IDS = ['today', 'garden', 'focus', 'teach', 'work', 'ranking']

const PATH_TO_VIEW = Object.fromEntries(ALL_ROUTES.map((item) => [item.path, item.id]))
const VIEW_TO_PATH = Object.fromEntries(ALL_ROUTES.map((item) => [item.id, item.path]))

function TopicPicker({ topics, value, onChange, buttonId = 'topic-picker-btn' }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const wrapRef = useRef(null)
  const searchRef = useRef(null)

  const selected = topics.find((t) => String(t.id) === String(value)) || topics[0] || null
  const q = query.trim().toLowerCase()
  const filtered = q
    ? topics.filter((t) =>
        `${t.name} ${t.subject_name} ${t.keywords || ''}`.toLowerCase().includes(q)
      )
    : topics

  useEffect(() => {
    if (!open) return
    searchRef.current?.focus()
    function handleOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    function handleEsc(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [open])

  const dotFor = (fresh) => (fresh > 0.6 ? '#1f7a49' : fresh > 0.3 ? '#b57900' : '#b42318')

  return (
    <div className="topic-picker" ref={wrapRef}>
      <button
        type="button"
        id={buttonId}
        className="topic-picker-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches) {
            onNavigate('notifications')
            return
          }
          setOpen((o) => !o)
        }}
      >
        {selected ? (
          <span className="topic-picker-main">
            <span className="topic-dot" style={{ background: dotFor(selected.freshness ?? 0) }} />
            <span style={{ minWidth: 0 }}>
              <span className="topic-picker-title" style={{ display: 'block' }}>{selected.name}</span>
              <span className="topic-picker-sub" style={{ display: 'block' }}>
                {selected.subject_name} · {selected.stage}
              </span>
            </span>
          </span>
        ) : (
          <span className="topic-picker-sub">Select a topic</span>
        )}
        <span className="topic-picker-right">
          {selected && (
            <span className="status-badge tabular">
              {Math.round(selected.growth_pct ?? (selected.freshness ?? 0) * 100)}%
            </span>
          )}
          <span aria-hidden="true" style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
            {open ? '▲' : '▼'}
          </span>
        </span>
      </button>

      {open && (
        <div className="topic-picker-menu" role="listbox" aria-label="Choose a topic">
          <div className="topic-search-wrap">
            <span className="topic-search-icon" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
              </svg>
            </span>
            <input
              ref={searchRef}
              type="text"
              className="topic-search-input"
              placeholder="Search topic, subject, or keyword..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="topic-search-clear"
                aria-label="Clear search"
                onClick={() => setQuery('')}
              >
                ×
              </button>
            )}
          </div>

          {filtered.length ? (
            <ul className="topic-picker-list">
              {filtered.map((t) => {
                const isSelected = selected && String(t.id) === String(selected.id)
                const pct = Math.round(t.growth_pct ?? (t.freshness ?? 0) * 100)
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      className={`topic-picker-option ${isSelected ? 'selected' : ''}`}
                      onClick={() => {
                        onChange(String(t.id))
                        setOpen(false)
                        setQuery('')
                      }}
                    >
                      <span className="topic-picker-main">
                        <span className="topic-dot" style={{ background: dotFor(t.freshness ?? 0) }} />
                        <span>
                          <span className="topic-picker-title" style={{ display: 'block', fontSize: '0.88rem' }}>
                            {t.name}
                          </span>
                          <span className="topic-picker-sub" style={{ display: 'block' }}>
                            {t.subject_name} · {t.stage}
                          </span>
                        </span>
                      </span>
                      <span className="status-badge tabular">{pct}%</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="record-meta" style={{ padding: '0.5rem 0.6rem' }}>
              No matching topics found.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function getViewFromLocation() {
  const raw = window.location.pathname.replace(/\/+$/, '') || '/'
  return PATH_TO_VIEW[raw] || 'today'
}

/* Custom Sproutly seedling mark matching user's uploaded icon */
const TUTORIAL_KEY_PREFIX = 'sproutly_tutorial_seen_v1:'


const PAGE_TOURS = {
  garden: [
    {
      selector: '.garden-figure, .scene, canvas',
      title: '1. Your living garden',
      body: 'Each topic you add in My work plants one seed. Completing or teaching its tasks splits 100% growth equally from seed to full tree.',
    },
    {
      selector: 'button[aria-label*="Zoom" i], .zoom-controls, .garden-figure, canvas',
      title: '2. Zoom & explore',
      body: 'Use the + and − buttons on the right to zoom in on your beds and inspect individual plants up close.',
    },
    {
      selector: '.garden-figure, .scene, canvas',
      title: '3. Tap any plant',
      body: 'Tap any seed, sprout, or tree to check its recall freshness and tasks taught, then jump straight into Teach Bleep or Focus.',
    },
  ],
  focus: [
    {
      selector: '.topic-select-trigger, .topic-picker, #main-content[data-view="focus"] select, .timer-face',
      title: '1. Choose a topic',
      body: 'Select the subject topic you are about to study so your focus minutes count toward the right plant.',
    },
    {
      selector: '.timer-face',
      title: '2. Run the focus timer',
      body: 'Track your session down to the millisecond. It auto-pauses if you switch tabs so your focus score stays honest.',
    },
    {
      selector: 'text:Start, text:Stop and teach, .btn-primary',
      title: '3. Stop & teach check',
      body: 'Tap Start to begin, and when you finish, hit Stop and teach check to explain what you learned to Bleep.',
    },
  ],
  teach: [
    {
      selector: '.topic-select-trigger, [aria-haspopup="listbox"], text:seed, text:sprout, text:blooming, text:tree, text:fruit, main button',
      title: '1. Pick a topic or task',
      body: 'Choose the exact topic or task you studied so Bleep knows what concepts to grade you on.',
    },
    {
      selector: 'textarea, input[type="text"]',
      title: '2. Explain in your own words',
      body: 'Teach Bleep like you are explaining the idea to a friend — simple, clear sentences beat memorized definitions.',
    },
    {
      selector: 'text:Send, text:Check, text:Submit, button[type="submit"], main h1',
      title: '3. Auto-check & grow',
      body: 'Scoring 50% or higher automatically checks off the task in My work and grows that topic’s tree in your Garden.',
    },
  ],
  work: [
    {
      selector: 'text:add subject, text:add topic, main h2',
      title: '1. Create a subject column',
      body: 'Tap + Add subject to start a column for each course, project, or exam (e.g., Biology or Data Structures).',
    },
    {
      selector: 'text:add topic, text:binary search, text:data structures, main h2',
      title: '2. Add a topic / chapter',
      body: 'Inside any subject column, tap + Add topic. Every topic you add plants one single seed in your Garden.',
    },
    {
      selector: 'input[placeholder*="task" i], text:add task, text:add a task, input[type="checkbox"]',
      title: '3. Break it into tasks',
      body: 'Add bite-sized tasks under each topic (like “pg 23–39” or “Solve 3 problems”). Each task holds an equal share of the seed’s 100% growth.',
    },
    {
      selector: 'text:teach, button[aria-label*="Teach" i]',
      title: '4. Teach Bleep to grow it',
      body: 'Tap Teach next to any topic or task when you finish studying. Pass with 50%+ and the task auto-checks and grows your tree.',
    },
  ],
  progress: [
    {
      selector: 'main h1, .page-title',
      title: 'Recall progress',
      body: 'Track your weekly focus minutes, mastery trends, and recall health across every subject.',
    },
  ],
  subjects: [
    {
      selector: '.subj-work-btn, .subj-top',
      title: 'Subjects overview',
      body: 'Review every subject, exam date, and topic progress bar in one place. Tap My work to add new topics or tasks.',
    },
    {
      selector: '.subj-topic-actions, .subj-card',
      title: 'Quick actions',
      body: 'Tap Teach to quiz yourself with Bleep, or use the pencil and trash icons to rename or delete items.',
    },
  ],
  settings: [
    {
      selector: '.theme-toggle-card, input[type="search"], main h1',
      title: 'Account & preferences',
      body: 'Search settings, switch Light/Dark mode, update your profile photo or gender, and manage your account.',
    },
  ],
}

const TOUR_ICONS = {
  nav: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" />
    </svg>
  ),
  board: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="5" height="16" rx="1" /><rect x="10" y="4" width="5" height="11" rx="1" /><rect x="17" y="4" width="4" height="14" rx="1" />
    </svg>
  ),
  stats: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19h16" /><path d="M7 15v-4" /><path d="M12 15V7" /><path d="M17 15v-6" />
    </svg>
  ),
  spark: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3z" />
    </svg>
  ),
  sprout: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22v-9" /><path d="M12 13C12 8 8 5 3 5c0 5 3 8 9 8z" /><path d="M12 11c0-4 3-7 8-7 0 4-3 7-8 7z" />
    </svg>
  ),
  bell: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  ),
  list: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 6h11" /><path d="M9 12h11" /><path d="M9 18h11" /><circle cx="4" cy="6" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="18" r="1" />
    </svg>
  ),
}

const TUTORIAL_STEPS = [
  {
    icon: 'nav',
    selector: '.primary-nav, .header-nav, nav[aria-label="Primary navigation"]',
    title: 'Navigation bar',
    body: 'Switch between Today, Garden, Focus, Teach, and My work — everything stays synced to your live database.',
  },
  {
    icon: 'stats',
    selector: '.kpi-strip',
    title: 'Live stats',
    body: 'Track focus minutes this week, active tasks completed, and overall garden health in real time.',
  },
  {
    icon: 'board',
    selector: 'a[href="/work"], .dashboard-quick-nav',
    title: 'My work board',
    body: 'The single place to organize Subject → Topic/Chapter → Task (like pg 23–39) on a Trello-style dotted-grid board.',
  },
  {
    icon: 'spark',
    selector: 'a[href="/teach"], .page-header .btn-accent',
    title: 'Teach Bleep to check off tasks',
    body: 'Pick a task and explain it in your own words. When Bleep verifies your understanding (50%+), it auto-checks off the task.',
  },
  {
    icon: 'sprout',
    selector: '#home-garden-heading, .garden-section',
    title: 'Study garden',
    body: 'Each topic plants one single seed and splits 100% growth equally across its tasks. Complete them all to grow a full tree.',
  },
  {
    icon: 'list',
    selector: '[aria-labelledby="priorities-heading"]',
    title: 'Priority queue',
    body: 'Automatically ranked by upcoming deadlines and pending tasks so you always know what to study next.',
  },
  {
    icon: 'bell',
    selector: 'button[aria-label="Notifications"], .header-utility',
    title: 'Notifications',
    body: 'See upcoming exams, remaining tasks to teach Bleep, and 100% grown trees right next to your avatar.',
  },
]

function GuidedCursorTour({ steps, stepIndex, onNext, onBack, onClose }) {
  useEffect(() => {
    return () => {
      const resetAll = () => {
        window.scrollTo(0, 0)
        document.documentElement.scrollTop = 0
        document.body.scrollTop = 0
        document.querySelectorAll('*').forEach((el) => {
          if (el.scrollTop > 0) el.scrollTop = 0
        })
      }
      resetAll()
      requestAnimationFrame(resetAll)
      setTimeout(resetAll, 60)
      setTimeout(resetAll, 220)
    }
  }, []) // RESET_SCROLL_ON_TOUR_EXIT

  const [rect, setRect] = useState(null)
  const [pulseKey, setPulseKey] = useState(0)
  const activeStep = steps[stepIndex]

  useEffect(() => {
    if (!activeStep) return
    let rafId = null
    const timers = []

    function isVis(node) {
      if (!node) return false
      const nr = node.getBoundingClientRect()
      const ncs = window.getComputedStyle(node)
      return nr.width > 0 && nr.height > 0 && ncs.display !== 'none' && ncs.visibility !== 'hidden'
    }

    function isTourVis(node) {
      if (!node) return false
      const nr = node.getBoundingClientRect()
      const ncs = window.getComputedStyle(node)
      return nr.width > 0 && nr.height > 0 && ncs.display !== 'none' && ncs.visibility !== 'hidden'
    }

    function findVisible(sel) {
      if (!sel) return null
      const parts = sel.split(',').map((s) => s.trim()).filter(Boolean)
      for (const part of parts) {
        if (part.startsWith('text:')) {
          const needle = part.slice(5).trim().toLowerCase()
          const cands = Array.from(document.querySelectorAll('button, a, [role="button"], h2, h3, p, span'))
          const hit = cands.find((el) => {
            if (!isTourVis(el)) return false
            const txt = (el.innerText || el.textContent || '').trim().toLowerCase()
            return txt.length > 0 && txt.length <= 60 && txt.includes(needle)
          })
          if (hit) return hit
        } else {
          try {
            const hit = Array.from(document.querySelectorAll(part)).find(isTourVis)
            if (hit) return hit
          } catch {}
        }
      }
      return null
    }

    function measure() {
      const el = findVisible(activeStep.selector)
      if (!el) {
        setRect(null)
        return
      }
      const r = el.getBoundingClientRect()
      const cs = window.getComputedStyle(el)
      const parsedRadius = parseFloat(cs.borderTopLeftRadius)
      const radius = Number.isFinite(parsedRadius)
        ? Math.min(999, parsedRadius + 6)
        : 14
      setRect({
        top: r.top,
        left: r.left,
        width: r.width,
        height: r.height,
        right: r.right,
        bottom: r.bottom,
        radius,
      })
    }

    const target = findVisible(activeStep.selector)
    if (target && !target.closest('.mobile-navigation, .site-header, header')) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
      // Measure immediately, mid-scroll, and after smooth scroll settles so spotlight hugs tightly
      measure()
      timers.push(window.setTimeout(() => { measure(); setPulseKey((k) => k + 1) }, 220))
      timers.push(window.setTimeout(measure, 480))
      timers.push(window.setTimeout(measure, 720))
    } else {
      measure()
    }

    const handleMove = () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      rafId = window.requestAnimationFrame(measure)
    }

    window.addEventListener('resize', handleMove)
    window.addEventListener('scroll', handleMove, true)
    return () => {
      window.removeEventListener('resize', handleMove)
      window.removeEventListener('scroll', handleMove, true)
      if (rafId) window.cancelAnimationFrame(rafId)
      timers.forEach((t) => window.clearTimeout(t))
    }
  }, [activeStep])

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800

  // Place the rounded cursor cleanly at the bottom-right corner so button text stays 100% visible
  const cursorX = rect
    ? Math.min(vw - 44, Math.max(18, rect.right - 10))
    : vw / 2
  const cursorY = rect
    ? Math.min(vh - 44, Math.max(18, rect.bottom - 10))
    : vh / 2

  // Position floating popover safely beside or below/above the target without covering it
  const cardW = Math.min(312, vw - 24)
  const cardH = 178
  let popLeft = cursorX + 26
  let popTop = cursorY + 14

  if (popLeft + cardW > vw - 14) {
    // Flip to the left of the target if near the right edge
    popLeft = rect
      ? Math.max(12, rect.left - cardW - 22)
      : Math.max(12, cursorX - cardW - 22)
  }
  if (popTop + cardH > vh - 14) {
    popTop = rect
      ? Math.max(12, rect.top - cardH - 18)
      : Math.max(12, cursorY - cardH - 18)
  }
  // If flipping left still sits over a wide target, dock neatly below or above centered
  if (rect && popLeft < rect.right && popLeft + cardW > rect.left && popTop < rect.bottom && popTop + cardH > rect.top) {
    popLeft = Math.min(vw - cardW - 14, Math.max(12, rect.left + rect.width / 2 - cardW / 2))
    popTop = rect.bottom + 20 + cardH <= vh - 14
      ? rect.bottom + 20
      : Math.max(12, rect.top - cardH - 20)
  }

  return (
    <div className="tour-overlay" role="dialog" aria-modal="true" aria-label="Interactive feature tour">
      {/* Crisp spotlight ring hugging target's exact border-radius */}
      {rect && (
        <div
          className="tour-spotlight"
          style={{
            top: `${Math.max(4, rect.top - 5)}px`,
            left: `${Math.max(4, rect.left - 5)}px`,
            width: `${Math.max(24, rect.width + 10)}px`,
            height: `${Math.max(24, rect.height + 10)}px`,
            borderRadius: `${rect.radius}px`,
          }}
        />
      )}

      {/* Exact rounded chunky arrow cursor + playful click tap ripple */}
      <div
        className="tour-cursor-wrap"
        style={{
          transform: `translate3d(${cursorX}px, ${cursorY}px, 0)`,
        }}
        aria-hidden="true"
      >
        <span key={`r-${pulseKey}`} className="tour-cursor-ripple" />
        <div key={`c-${pulseKey}`} className="tour-cursor-tap">
          <svg className="tour-cursor-svg" width="32" height="32" viewBox="0 0 64 64" fill="none">
            <path
              d="M16 12C16 6.8 21.8 3.8 26.0 6.8L54.0 27.0C58.4 30.2 56.3 37.2 50.9 37.4L39.0 37.9C35.6 38.0 32.5 39.9 30.9 42.9L26.8 50.8C24.1 56.0 16.4 54.1 16.3 48.2L16 12Z"
              fill="#0f1410"
              stroke="#ffffff"
              strokeWidth="4"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>

      {/* Floating popup near cursor */}
      <div
        className={`tour-popover ${rect && ((rect.top - 72) > (window.innerHeight - rect.bottom - 76)) ? "tour-popover-top" : "tour-popover-bottom"}`}
        style={{
          width: `${cardW}px`,
          transform: `translate3d(${popLeft}px, ${popTop}px, 0)`,
        }}
      >
        <div className="spread-row" style={{ marginBottom: '0.45rem' }}>
          <span className="tutorial-step-pill">
            {stepIndex + 1} / {steps.length}
          </span>
          <button type="button" className="footer-legal-btn tutorial-skip-btn" onClick={onClose}>
            Skip
          </button>
        </div>

        <div key={stepIndex} className="tutorial-step-content" style={{ marginBottom: '0.8rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.35rem' }}>
            <span
              style={{
                width: 'auto',
                height: 'auto',
                borderRadius: 0,
                background: 'transparent',
                border: 'none',
                color: '#097739',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {TOUR_ICONS[activeStep.icon] || TOUR_ICONS.sprout}
            </span>
            <h2 className="tour-popover-title" style={{ margin: 0 }}>{activeStep.title}</h2>
          </div>
          <p className="tour-popover-body" style={{ margin: 0 }}>{activeStep.body}</p>
        </div>

        <div className="tour-popover-footer">
          <div className="tutorial-dots" aria-hidden="true">
            {steps.map((_, idx) => (
              <span
                key={idx}
                className={`tutorial-dot ${idx === stepIndex ? 'active' : ''}`}
              />
            ))}
          </div>
          <div className="action-row" style={{ gap: '0.4rem' }}>
            {stepIndex > 0 && (
              <button type="button" className="btn-secondary btn-sm" onClick={onBack}>
                Back
              </button>
            )}
            {stepIndex < steps.length - 1 ? (
              <button type="button" className="btn-primary btn-sm" onClick={onNext}>
                Next
              </button>
            ) : (
              <button type="button" className="btn-primary btn-sm" onClick={onClose}>
                Done
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

const COOKIE_CONSENT_KEY = 'sproutly_cookie_consent_v1'

function readCookieConsent() {
  try {
    const raw = window.localStorage.getItem(COOKIE_CONSENT_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function BrandLogo() {
  return (
    <svg viewBox="0 0 100 100" fill="none" aria-hidden="true">
      <path
        fill="#ffffff"
        d="M24 6 H28 C42 6 50 18 50 32 V46 C34 45 24 35 24 22 Z"
      />
      <path
        fill="#b6f263"
        d="M52 45 C52 33 60 23 76 23 C75 35 66 44 52 45 Z"
      />
      <path
        fill="#ffffff"
        d="M47 48 C33 49 26 59 26 70 C26 81 36 88 50 95 C64 88 74 81 74 70 C74 59 67 49 52 48 V66 H47 Z"
      />
    </svg>
  )
}

function SproutOutlineIcon() {
  return (
    <svg viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">
      <path d="M24 6 H28 C42 6 50 18 50 32 V46 C34 45 24 35 24 22 Z" />
      <path d="M52 45 C52 33 60 23 76 23 C75 35 66 44 52 45 Z" />
      <path d="M47 48 C33 49 26 59 26 70 C26 81 36 88 50 95 C64 88 74 81 74 70 C74 59 67 49 52 48 V66 H47 Z" />
    </svg>
  )
}

function SignOutIcon() {
  return (
    <svg fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24" aria-hidden="true">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6A2.25 2.25 0 0 0 5.25 5.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9"
      />
    </svg>
  )
}

function DropletIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M10 2.5 C14 7.5 15.5 10.8 15.5 13 C15.5 16 13 18 10 18 C7 18 4.5 16 4.5 13 C4.5 10.8 6 7.5 10 2.5Z"
        fill="#2246c4"
        stroke="#161f18"
        strokeWidth="1.3"
      />
    </svg>
  )
}

function ClockIcon() {
  return (
    <svg fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.25" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 7.5v4.75l3 1.75" />
    </svg>
  )
}

function ChatIcon() {
  return (
    <svg fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 8.25h9m-9 3.75h5.25M21 12c0 4.418-4.03 8-9 8a9.86 9.86 0 0 1-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8Z" />
    </svg>
  )
}

function DownloadIcon() {
  return (
    <svg fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
    </svg>
  )
}

function MobileNavIcon({ id }) {
  if (id === 'today') {
    return (
      <svg fill="none" stroke="currentColor" strokeWidth="1.85" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5 12 3l9 7.5M5.25 9.75V20.25h13.5V9.75" />
      </svg>
    )
  }
  if (id === 'garden') return <SproutOutlineIcon />
  if (id === 'focus') return <ClockIcon />
  if (id === 'teach') return <ChatIcon />
  if (id === 'work') {
    return (
      <svg fill="none" stroke="currentColor" strokeWidth="1.85" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="5" height="16" rx="1.2" />
        <rect x="10" y="4" width="5" height="11" rx="1.2" />
        <rect x="17" y="4" width="4" height="14" rx="1.2" />
      </svg>
    )
  }
  if (id === 'ranking') {
    return (
      <svg fill="none" stroke="currentColor" strokeWidth="1.85" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3" />
      </svg>
    )
  }
  return (
    <svg fill="none" stroke="currentColor" strokeWidth="1.85" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
    </svg>
  )
}

function formatClock(seconds) {
  const m = String(Math.floor(seconds / 60)).padStart(2, '0')
  const s = String(seconds % 60).padStart(2, '0')
  return `${m}:${s}`
}

function getInitials(user) {
  const source = (user?.profile?.display_name || user?.username || 'S').trim()
  const parts = source.split(/[\s_.-]+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return source.slice(0, 2).toUpperCase()
}

function useEmailAvatar(email, explicitUrl) {
  const [url, setUrl] = useState(explicitUrl || null)

  useEffect(() => {
    if (explicitUrl) {
      setUrl(explicitUrl)
      return
    }
    const clean = (email || '').trim().toLowerCase()
    if (!clean || !window.crypto?.subtle) {
      setUrl(null)
      return
    }
    let cancelled = false
    const data = new TextEncoder().encode(clean)
    window.crypto.subtle
      .digest('SHA-256', data)
      .then((buf) => {
        if (cancelled) return
        const hash = Array.from(new Uint8Array(buf))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('')
        setUrl(`https://www.gravatar.com/avatar/${hash}?d=404&s=96`)
      })
      .catch(() => {
        if (!cancelled) setUrl(null)
      })
    return () => {
      cancelled = true
    }
  }, [email, explicitUrl])

  return url
}

function NotificationsMenu({ dashboard, subjectsData, onNavigate, onOpenTeach }) {
  const [open, setOpen] = useState(false)
  const [readIds, setReadIds] = useState(() => new Set())
  const wrapRef = useRef(null)

  useEffect(() => {
    if (!open) return
    function onDocClick(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false)
    }
    function onKey(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const items = []
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  ;(subjectsData?.subjects || []).forEach((s) => {
    if (s.exam_date) {
      const d = new Date(s.exam_date + 'T00:00:00')
      const diff = Math.round((d - today) / 86400000)
      if (diff >= 0 && diff <= 14) {
        items.push({
          id: `exam-${s.id}`,
          title: `${s.name} exam ${diff === 0 ? 'today' : `in ${diff} day${diff === 1 ? '' : 's'}`}`,
          meta: s.exam_date,
          action: () => onNavigate('work'),
        })
      }
    }
    ;(s.topics || []).forEach((t) => {
      const tasks = t.tasks || []
      const done = t.done_tasks ?? tasks.filter((tk) => tk.done).length
      const total = t.total_tasks ?? tasks.length
      if (total > 0 && done === total) {
        items.push({
          id: `tree-${t.id}`,
          title: `${t.name} reached 100%!`,
          meta: `${s.name} · Full tree grown`,
          action: () => onNavigate('garden'),
        })
      } else if (total > done) {
        const nextTask = tasks.find((tk) => !tk.done)
        items.push({
          id: `pending-${t.id}`,
          title: `${total - done} task${total - done === 1 ? '' : 's'} left in ${t.name}`,
          meta: nextTask ? `Next: ${nextTask.title}` : s.name,
          action: () => (nextTask && onOpenTeach ? onOpenTeach(t.id, nextTask.id) : onNavigate('teach')),
        })
      }
    })
  })

  if (items.length === 0 && (dashboard?.priority?.length || 0) > 0) {
    dashboard.priority.slice(0, 3).forEach((item, idx) => {
      items.push({
        id: `prio-${idx}`,
        title: item.title,
        meta: item.reason,
        action: () => onNavigate(item.action_view || 'work'),
      })
    })
  }

  const unreadCount = items.filter((it) => !readIds.has(it.id)).length

  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
      <button
        type="button"
        aria-label="Notifications"
        title="Notifications"
        onClick={() => setOpen((o) => !o)}
        style={{
          position: 'relative',
          width: 36,
          height: 36,
          borderRadius: 999,
          border: '1px solid #e4e4e7',
          background: open ? '#f4f4f5' : '#ffffff',
          color: '#27272a',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: 8,
        }}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span
            style={{
              position: 'absolute',
              top: -3,
              right: -3,
              minWidth: 17,
              height: 17,
              padding: '0 4px',
              borderRadius: 999,
              background: '#097739',
              border: '2px solid #ffffff',
              color: '#ffffff',
              fontSize: '0.62rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              lineHeight: 1,
              boxSizing: 'border-box',
            }}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="notif-panel"
          style={{
            position: 'absolute',
            top: 'calc(100% + 10px)',
            right: 0,
            width: 310,
            maxWidth: '90vw',
            background: '#ffffff',
            border: '1px solid #e4e4e7',
            borderRadius: 14,
            boxShadow: '0 14px 36px rgba(0, 0, 0, 0.12)',
            zIndex: 80,
            overflow: 'hidden',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.7rem 0.9rem', borderBottom: '1px solid #f4f4f5' }}>
            <strong style={{ fontSize: '0.88rem', color: '#18181b' }}>Notifications</strong>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => setReadIds(new Set(items.map((it) => it.id)))}
                style={{ border: 'none', background: 'transparent', color: '#097739', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
              >
                Mark all read
              </button>
            )}
          </div>
          <div style={{ maxHeight: 300, overflowY: 'auto' }}>
            {items.length > 0 ? (
              items.map((it) => {
                const isRead = readIds.has(it.id)
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => {
                      setReadIds((prev) => new Set(prev).add(it.id))
                      setOpen(false)
                      it.action()
                    }}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      border: 'none',
                      borderBottom: '1px solid #f4f4f5',
                      background: isRead ? '#ffffff' : '#f8fafc',
                      padding: '0.7rem 0.9rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                    }}
                  >
                    <span style={{ fontSize: '0.83rem', fontWeight: isRead ? 500 : 600, color: '#18181b' }}>{it.title}</span>
                    <span style={{ fontSize: '0.74rem', color: '#71717a' }}>{it.meta}</span>
                  </button>
                )
              })
            ) : (
              <p style={{ margin: 0, padding: '1rem', fontSize: '0.83rem', color: '#71717a', textAlign: 'center' }}>
                All caught up! No notifications right now.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function resizeAvatarFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const size = 160
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        const minSide = Math.min(img.width, img.height)
        const sx = (img.width - minSide) / 2
        const sy = (img.height - minSide) / 2
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size)
        resolve(canvas.toDataURL('image/jpeg', 0.82))
      }
      img.onerror = reject
      img.src = reader.result
    }
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

function AvatarMenu({ user, onNavigate, onLogout }) {
  const [open, setOpen] = useState(false)
  const [imgFailed, setImgFailed] = useState(false)
  const wrapRef = useRef(null)
  const avatarUrl = useEmailAvatar(user?.email, user?.profile?.avatar_url)

  useEffect(() => {
    setImgFailed(false)
  }, [avatarUrl])

  useEffect(() => {
    if (!open) return
    function onDocClick(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    function onKey(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const initials = getInitials(user)
  const showImg = avatarUrl && !imgFailed

  return (
    <div className="avatar-menu-wrap" ref={wrapRef}>
      <button
        type="button"
        className="avatar-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${user?.username}`}
        title={user?.email || `@${user?.username}`}
      >
        {showImg ? (
          <img
            src={avatarUrl}
            alt={user?.profile?.display_name || user?.username}
            onError={() => setImgFailed(true)}
          />
        ) : (
          <span>{initials}</span>
        )}
      </button>

      {open && (
        <div className="avatar-dropdown" role="menu">
          <div className="avatar-dropdown-head">
            <span className="avatar-dropdown-thumb" aria-hidden="true">
              {showImg ? <img src={avatarUrl} alt="" /> : initials}
            </span>
            <div style={{ minWidth: 0 }}>
              <p className="avatar-dropdown-name">
                {user?.profile?.display_name || user?.username}
              </p>
              <p className="avatar-dropdown-email">
                {user?.email || `@${user?.username}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="menuitem"
            className="avatar-menu-item"
            onClick={() => { setOpen(false); onNavigate('ranking') }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" />
              <path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3" />
            </svg>
            <span>Ranking</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="avatar-menu-item"
            onClick={() => { setOpen(false); onNavigate('progress') }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 19h16" />
              <path d="M7 15v-4" />
              <path d="M12 15V7" />
              <path d="M17 15v-6" />
            </svg>
            <span>Progress</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="avatar-menu-item"
            onClick={() => { setOpen(false); onNavigate('subjects') }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
            <span>Subjects</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="avatar-menu-item"
            onClick={() => { setOpen(false); onNavigate('settings') }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
            <span>Settings</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="avatar-menu-item danger"
            onClick={() => { setOpen(false); onLogout() }}
          >
            <SignOutIcon />
            <span>Sign out</span>
          </button>
        </div>
      )}

    </div>
  )
}

export default function App() {
  useEffect(() => {
    const onCaptureChange = (e) => {
      const input = e.target
      if (!input || input.tagName !== 'INPUT' || input.type !== 'file') return
      if (input.dataset.sproutlyCropped === '1') {
        delete input.dataset.sproutlyCropped
        return
      }
      const accept = (input.getAttribute('accept') || '').toLowerCase()
      const file = input.files?.[0]
      if (!file) return
      if (!accept.includes('image') && !file.type.startsWith('image/')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      const origInput = input
      setCropState({
        file,
        onDone: (dataUrl) => {
          fetch(dataUrl)
            .then((r) => r.blob())
            .then((blob) => {
              const croppedFile = new File([blob], 'avatar.jpg', { type: 'image/jpeg' })
              const dt = new DataTransfer()
              dt.items.add(croppedFile)
              origInput.files = dt.files
              origInput.dataset.sproutlyCropped = '1'
              origInput.dispatchEvent(new Event('change', { bubbles: true }))
            })
        },
      })
    }
    document.addEventListener('change', onCaptureChange, true)
    return () => document.removeEventListener('change', onCaptureChange, true)
  }, [])

  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('sproutly_theme') || 'light' } catch { return 'light' }
  })
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('sproutly_theme', theme) } catch {}
  }, [theme])

  const [cropState, setCropState] = useState(null)
  const openPhotoCropper = (file, onDone) => {
    if (!file) return
    setCropState({ file, onDone })
  }

  const [authLoading, setAuthLoading] = useState(true)
  const [user, setUser] = useState(null)
  const [view, setView] = useState(() => getViewFromLocation())
  const [authMode, setAuthMode] = useState('login')
  const [cookieConsent, setCookieConsent] = useState(() => readCookieConsent())
  const [showCookieModal, setShowCookieModal] = useState(false)
  const [showTutorial, setShowTutorial] = useState(false)
  const [editingSubjectId, setEditingSubjectId] = useState(null)
  const [editSubjectForm, setEditSubjectForm] = useState({ name: '', exam_date: '' })
  const [editingTopicId, setEditingTopicId] = useState(null)
  const [editTopicForm, setEditTopicForm] = useState({ name: '', keywords: '', subject_id: '' })

  async function handleSaveSubjectEdit(e, subjectId) {
    e.preventDefault()
    try {
      await api.updateSubject(subjectId, {
        name: editSubjectForm.name.trim(),
        exam_date: editSubjectForm.exam_date || null,
      })
      setEditingSubjectId(null)
      showFlash('Subject updated.')
      await loadAllData()
    } catch (err) {
      showFlash(err.message || 'Could not update subject.', 'error')
    }
  }

  async function handleDeleteSubject(subject) {
    if (!window.confirm(`Delete "${subject.name}" and all its topics?`)) return
    try {
      await api.deleteSubject(subject.id)
      showFlash(`Deleted "${subject.name}".`)
      await loadAllData()
    } catch (err) {
      showFlash(err.message || 'Could not delete subject.', 'error')
    }
  }

  async function handleSaveTopicEdit(e, topicId) {
    e.preventDefault()
    try {
      await api.updateTopic(topicId, {
        name: editTopicForm.name.trim(),
        keywords: editTopicForm.keywords.trim(),
        subject_id: editTopicForm.subject_id,
      })
      setEditingTopicId(null)
      showFlash('Topic updated.')
      await loadAllData()
    } catch (err) {
      showFlash(err.message || 'Could not update topic.', 'error')
    }
  }

  async function handleDeleteTopic(topic) {
    if (!window.confirm(`Delete topic "${topic.name}"?`)) return
    try {
      await api.deleteTopic(topic.id)
      showFlash(`Deleted "${topic.name}".`)
      await loadAllData()
    } catch (err) {
      showFlash(err.message || 'Could not delete topic.', 'error')
    }
  }

  const [showReviewPrompt, setShowReviewPrompt] = useState(false)
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewComment, setReviewComment] = useState('')
  const [reviewSaving, setReviewSaving] = useState(false)
  const [reviewError, setReviewError] = useState('')

  useEffect(() => {
    if (!user?.id) {
      setShowReviewPrompt(false)
      return
    }
    const seenKey = `sproutly_first_seen_${user.id}`
    const snoozeKey = `sproutly_review_snooze_${user.id}`
    const doneKey = `sproutly_review_done_${user.id}`
    if (localStorage.getItem(doneKey)) return

    let firstSeen = Number(localStorage.getItem(seenKey) || 0)
    if (!firstSeen) {
      firstSeen = Date.now()
      localStorage.setItem(seenKey, String(firstSeen))
    }

    const TWO_HOURS = 2 * 60 * 60 * 1000
    const DAY = 24 * 60 * 60 * 1000
    const snoozedAt = Number(localStorage.getItem(snoozeKey) || 0)
    if (snoozedAt && Date.now() - snoozedAt < DAY) return

    const checkAndShow = () => {
      api.reviews()
        .then((res) => {
          if (res?.my_review) {
            localStorage.setItem(doneKey, '1')
          } else {
            setShowReviewPrompt(true)
          }
        })
        .catch(() => {})
    }

    const remaining = Math.max(0, TWO_HOURS - (Date.now() - firstSeen))
    if (remaining === 0) {
      const t = setTimeout(checkAndShow, 12000)
      return () => clearTimeout(t)
    }
    const t = setTimeout(checkAndShow, remaining)
    return () => clearTimeout(t)
  }, [user?.id])

  function snoozeReviewPrompt() {
    if (user?.id) {
      localStorage.setItem(`sproutly_review_snooze_${user.id}`, String(Date.now()))
    }
    setShowReviewPrompt(false)
  }

  async function submitInAppReview(e) {
    e.preventDefault()
    setReviewError('')
    if (reviewComment.trim().length < 10) {
      setReviewError('Please write at least 10 characters.')
      return
    }
    setReviewSaving(true)
    try {
      await api.submitReview({ rating: reviewRating, comment: reviewComment.trim() })
      if (user?.id) localStorage.setItem(`sproutly_review_done_${user.id}`, '1')
      setShowReviewPrompt(false)
      setReviewComment('')
      showFlash('Thanks! Your review is now live on the Sproutly welcome page.')
    } catch (err) {
      setReviewError(err.message || 'Could not post review.')
    } finally {
      setReviewSaving(false)
    }
  }
  const [tutorialStep, setTutorialStep] = useState(0)
  const [cookieDraft, setCookieDraft] = useState(() => ({
    preferences: readCookieConsent()?.preferences ?? true,
    analytics: readCookieConsent()?.analytics ?? false,
  }))
  const [flash, setFlash] = useState(null)

  const [dashboard, setDashboard] = useState(null)
  const [subjectsData, setSubjectsData] = useState({ subjects: [], topics: [] })
  const [tasks, setTasks] = useState([])
  const [progressData, setProgressData] = useState(null)

  const [selectedTopicId, setSelectedTopicId] = useState('')
  const [selectedTaskId, setSelectedTaskId] = useState('')
  useEffect(() => {
    const lock = Boolean(user)
    document.documentElement.classList.toggle('app-no-scroll', lock)
    document.body.classList.toggle('app-no-scroll', lock)
    return () => {
      document.documentElement.classList.remove('app-no-scroll')
      document.body.classList.remove('app-no-scroll')
    }
  }, [user])

  const [showTeachHints, setShowTeachHints] = useState(false)
  const [workTaskForms, setWorkTaskForms] = useState({})
  const [rankingPeriod, setRankingPeriod] = useState('weekly')
  const [rankingData, setRankingData] = useState(null)
  const [rankingLoading, setRankingLoading] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [settingsQuery, setSettingsQuery] = useState('')
  const [settingsSection, setSettingsSection] = useState(null)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [addingTopicForSubject, setAddingTopicForSubject] = useState(null)
  const [addingSubjectOpen, setAddingSubjectOpen] = useState(false)
  const [editingTaskId, setEditingTaskId] = useState(null)
  const [editTaskTitle, setEditTaskTitle] = useState('')
  const [twoMinCheck, setTwoMinCheck] = useState(false)
  const [popId, setPopId] = useState(null)
  const [stageTransition, setStageTransition] = useState(null)
  const [inspectedTopic, setInspectedTopic] = useState(null)
  const [highlightNext, setHighlightNext] = useState(false)
  const [, setEcoTick] = useState(0)

  const [authForm, setAuthForm] = useState({ username: '', email: '', password: '', gender: '', avatar_url: '' })
  const [authBusy, setAuthBusy] = useState(false)

  const [subjectForm, setSubjectForm] = useState({ name: '', exam_date: '' })
  const [topicForm, setTopicForm] = useState({ subject_id: '', name: '', keywords: '' })
  const [taskForm, setTaskForm] = useState({ title: '', subject_id: '', due_date: '' })

  const [timerSeconds, setTimerSeconds] = useState(0)
  const [timerMs, setTimerMs] = useState(0)
  const [timerRunning, setTimerRunning] = useState(false)
  const [pausedByTab, setPausedByTab] = useState(false)
  const [autoPauseOnTabLeave, setAutoPauseOnTabLeave] = useState(() => {
    try {
      const saved = window.localStorage.getItem('sproutly_auto_pause_tab')
      return saved === null ? true : saved === 'true'
    } catch {
      return true
    }
  })
  const [timerStatus, setTimerStatus] = useState('')

  const [teachText, setTeachText] = useState('')
  const [teachResult, setTeachResult] = useState(null)
  const [teachHistory, setTeachHistory] = useState([])
  const [teachBusy, setTeachBusy] = useState(false)

  const [profileForm, setProfileForm] = useState({
    display_name: '',
    study_track: '',
    daily_study_goal_minutes: 120,
    location: '',
    bio: '',
    email: '',
  })
  const [settingsForm, setSettingsForm] = useState({
    focus_minutes_default: 25,
    break_minutes_default: 5,
    compact_dashboard: false,
    email_notifications_enabled: true,
  })

  const [transitionPhase, setTransitionPhase] = useState('idle')
  const transitionTimersRef = useRef([])

  const clearTransitionTimers = useCallback(() => {
    transitionTimersRef.current.forEach((id) => window.clearTimeout(id))
    transitionTimersRef.current = []
  }, [])

  useEffect(() => clearTransitionTimers, [clearTransitionTimers])

  const navigate = useCallback((nextView) => {
    const targetPath = VIEW_TO_PATH[nextView] || '/'
    if (nextView === view) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ view: nextView }, '', targetPath)
      }
      setView(nextView)
      window.scrollTo({ top: 0, behavior: 'auto' })
      return
    }

    clearTransitionTimers()
    setTransitionPhase('in')

    const swapTimer = window.setTimeout(() => {
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ view: nextView }, '', targetPath)
      }
      setView(nextView)
      window.scrollTo({ top: 0, behavior: 'auto' })
      setTransitionPhase('out')
    }, 260)

    const doneTimer = window.setTimeout(() => {
      setTransitionPhase('idle')
    }, 620)

    transitionTimersRef.current = [swapTimer, doneTimer]
  }, [view, clearTransitionTimers])

  function handleNavClick(e, targetView) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    navigate(targetView)
  }

  useEffect(() => {
    function onPopState() {
      setView(getViewFromLocation())
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    if (!user) {
      document.title = 'Sproutly — Study planner and living memory garden'
      return
    }
    const current = ALL_ROUTES.find((n) => n.id === view)
    document.title = `${current ? current.label : 'Today'} — Sproutly`
  }, [user, view])

  const showFlash = useCallback((text, tone = 'info') => {
    setFlash({ text, tone, id: Date.now() })
  }, [])

  useEffect(() => {
    if (!flash || flash.tone === 'error') return undefined
    const timer = window.setTimeout(() => setFlash(null), 3000)
    return () => window.clearTimeout(timer)
  }, [flash])

  const syncUserForms = useCallback((u) => {
    if (!u) return
    setProfileForm({
      display_name: u.profile?.display_name || '',
      study_track: u.profile?.study_track || '',
      daily_study_goal_minutes: u.profile?.daily_study_goal_minutes || 120,
      location: u.profile?.location || '',
      bio: u.profile?.bio || '',
      email: u.email || '',
    })
    setSettingsForm({
      focus_minutes_default: u.settings?.focus_minutes_default || 25,
      break_minutes_default: u.settings?.break_minutes_default || 5,
      compact_dashboard: Boolean(u.settings?.compact_dashboard),
      email_notifications_enabled: Boolean(u.settings?.email_notifications_enabled),
    })
  }, [])

  const CACHE_PREFIX = 'sproutly_bootstrap_v1:'

  const applyBootstrap = useCallback((boot) => {
    if (!boot) return
    const { dashboard: dash, subjects: subj, tasks: tsk, progress: prog } = boot
    if (dash) setDashboard(dash)
    if (subj) setSubjectsData(subj)
    if (tsk) setTasks(tsk.tasks || [])
    if (prog) setProgressData(prog)
    if (subj?.topics?.length) {
      setSelectedTopicId((current) =>
        current && subj.topics.some((t) => String(t.id) === String(current))
          ? current
          : String(subj.topics[0].id),
      )
    } else if (subj) {
      setSelectedTopicId('')
    }
    if (subj?.subjects?.length) {
      setTopicForm((prev) =>
        prev.subject_id && subj.subjects.some((s) => String(s.id) === String(prev.subject_id))
          ? prev
          : { ...prev, subject_id: String(subj.subjects[0].id) },
      )
    }
  }, [])

  const loadAllData = useCallback(async () => {
    const boot = await api.bootstrap()
    applyBootstrap(boot)
    try {
      const uid = user?.id || 'me'
      window.localStorage.setItem(CACHE_PREFIX + uid, JSON.stringify(boot))
    } catch {
      // Ignore storage quota errors
    }
  }, [applyBootstrap, user?.id])

  useEffect(() => {
    let mounted = true
    api
      .me()
      .then((res) => {
        if (!mounted) return
        if (res.authenticated && res.user) {
          setUser(res.user)
          syncUserForms(res.user)
          try {
            const cached = window.localStorage.getItem('sproutly_bootstrap_v1:' + res.user.id)
            if (cached) applyBootstrap(JSON.parse(cached))
          } catch {
            // Ignore malformed cache
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setAuthLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [syncUserForms])

  useEffect(() => {
    if (user) {
      loadAllData().catch((err) => showFlash(err.message, 'error'))
    }
  }, [user, loadAllData, showFlash])

  useEffect(() => {
    if (!timerRunning) {
      if (timerSeconds === 0) setTimerMs(0)
      return
    }
    const startWall = Date.now() - (timerSeconds * 1000 + timerMs * 10)
    const id = setInterval(() => {
      const elapsed = Math.max(0, Date.now() - startWall)
      setTimerSeconds(Math.floor(elapsed / 1000))
      setTimerMs(Math.floor((elapsed % 1000) / 10))
    }, 37)
    return () => clearInterval(id)
  }, [timerRunning])

  useEffect(() => {
    try {
      window.localStorage.setItem('sproutly_auto_pause_tab', String(autoPauseOnTabLeave))
    } catch {
      // Ignore storage errors
    }
  }, [autoPauseOnTabLeave])

  useEffect(() => {
    function onVisibility() {
      if (!autoPauseOnTabLeave) return
      if (document.hidden && timerRunning) {
        setPausedByTab(true)
        setTimerRunning(false)
        setTimerStatus('Paused while tab is hidden.')
      } else if (!document.hidden && pausedByTab) {
        setPausedByTab(false)
        setTimerRunning(true)
        setTimerStatus('Focusing now.')
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [timerRunning, pausedByTab, autoPauseOnTabLeave])

  function openInspectTopic(topicId) {
    const subs = dashboard?.garden?.subjects || []
    for (const s of subs) {
      const found = (s.topics || []).find((t) => t.id === topicId)
      if (found) {
        setInspectedTopic({ ...found, subjectName: s.name })
        return
      }
    }
    openTeachForTopic(topicId)
  }

  function openTeachForTopic(topicId, isCheck = false) {
    setSelectedTopicId(String(topicId))
    setTwoMinCheck(isCheck)
    setTeachResult(null)
    setTeachHistory([])
    setTeachText('')
    navigate('teach')
  }

  async function handleAuthSubmit(e) {
    e.preventDefault()
    setAuthBusy(true)
    setFlash(null)
    try {
      const res =
        authMode === 'login'
          ? await api.login({ username: authForm.username, password: authForm.password })
          : await api.register({
              username: authForm.username,
              email: authForm.email,
              password1: authForm.password,
              password2: authForm.password,
              gender: authForm.gender || '',
              avatar_url: authForm.avatar_url || '',
              gender: authForm.gender || '',
              avatar_url: authForm.avatar_url || '',
            })
      setUser(res.user)
      syncUserForms(res.user)
      navigate('today')
      setAuthForm({ username: '', email: '', password: '' })
      showFlash(authMode === 'login' ? 'Signed in.' : 'Account created.')
    } catch (err) {
      showFlash(err.message, 'error')
    } finally {
      setAuthBusy(false)
    }
  }

  async function handleLogout() {
    try {
      try {
      if (user?.id) window.localStorage.removeItem('sproutly_bootstrap_v1:' + user.id)
    } catch {}
    await api.logout()
      setUser(null)
      setDashboard(null)
      setSubjectsData({ subjects: [], topics: [] })
      setTasks([])
      setProgressData(null)
      setFlash(null)
      navigate('today')
    } catch (err) {
      showFlash(err.message, 'error')
    }
  }

  async function handleLoadStarter() {
    try {
      const res = await api.loadStarter()
      await loadAllData()
      showFlash(res.created ? 'Loaded starter subjects and topics!' : 'You already have subjects.')
    } catch (err) {
      showFlash(err.message, 'error')
    }
  }

  function saveCookieConsent(nextPrefs) {
    const payload = {
      essential: true,
      preferences: Boolean(nextPrefs.preferences),
      analytics: Boolean(nextPrefs.analytics),
      savedAt: new Date().toISOString(),
    }
    try {
      window.localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(payload))
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    setCookieConsent(payload)
    setCookieDraft({ preferences: payload.preferences, analytics: payload.analytics })
    setShowCookieModal(false)
  }

  useEffect(() => {
    if (!user?.id) {
      setShowTutorial(false)
      return
    }
    try {
      const seen = window.localStorage.getItem(`${TUTORIAL_KEY_PREFIX}${user.id}`)
      if (!seen) {
        setTutorialStep(0)
        setShowTutorial(true)
      }
    } catch {
      // Ignore storage errors
    }
  }, [user?.id])

  function dismissTutorial() {
    if (user?.id) {
      try {
        window.localStorage.setItem(`${TUTORIAL_KEY_PREFIX}${user.id}`, '1')
      } catch {
        // Ignore storage errors
      }
    }
    setShowTutorial(false)
  }

  function openTutorial() {
    navigate('today')
    setTutorialStep(0)
    setShowTutorial(true)
  }

  function openCookieSettings() {
    setCookieDraft({
      preferences: cookieConsent?.preferences ?? true,
      analytics: cookieConsent?.analytics ?? false,
    })
    setShowCookieModal(true)
  }

  async function handleNextDay() {
    try {
      await api.nextDay()
      await loadAllData()
      showFlash('Simulated +1 day.')
    } catch (err) {
      showFlash(err.message, 'error')
    }
  }

  const loadRanking = useCallback(async (period = rankingPeriod) => {
    setRankingLoading(true)
    try {
      const rank = await api.ranking(period)
      setRankingData(rank)
    } catch (err) {
      showFlash(err.message || 'Could not load ranking.', 'error')
    } finally {
      setRankingLoading(false)
    }
  }, [rankingPeriod, showFlash])

  useEffect(() => {
    if (!user?.id) {
      setRankingData(null)
      return
    }
    api.ranking(rankingPeriod).then(setRankingData).catch(() => {})
  }, [user?.id, rankingPeriod, view, dashboard?.week_minutes, dashboard?.tasks_done])

  // Silently sync with Turso every 30s while visible + on tab focus/reconnect
  useEffect(() => {
    if (!user?.id) return undefined
    return startBackgroundSync(() => loadAllData(), 30000)
  }, [user?.id, loadAllData])

  async function handleAddSubject(e) {
    e.preventDefault()
    const name = subjectForm.name.trim()
    if (!name) return
    const tempId = -Date.now()
    const optimistic = { id: tempId, name, exam_date: subjectForm.exam_date || null, topics: [] }
    setSubjectForm({ name: '', exam_date: '' })
    setSubjectsData((prev) => ({
      ...prev,
      subjects: [...(prev.subjects || []), optimistic],
    }))
    showFlash(`Added "${name}".`)
    try {
      const created = await api.createSubject({ name, exam_date: optimistic.exam_date })
      setTopicForm((prev) => ({ ...prev, subject_id: String(created.id) }))
      setSubjectsData((prev) => ({
        ...prev,
        subjects: (prev.subjects || []).map((s) => (s.id === tempId ? { ...created, topics: created.topics || [] } : s)),
      }))
      loadAllData().catch(() => {})
    } catch (err) {
      loadAllData().catch(() => {})
      showFlash(err.message, 'error')
    }
  }

  async function handleAddTopic(e) {
    e.preventDefault()
    const name = topicForm.name.trim()
    if (!name) return
    const subjId = Number(topicForm.subject_id)
    const subj = (subjectsData.subjects || []).find((s) => s.id === subjId)
    const tempId = -Date.now()
    const optimisticTopic = {
      id: tempId,
      subject_id: subjId,
      subject_name: subj?.name || '',
      name,
      keywords: topicForm.keywords.trim(),
      freshness: 0,
      fresh: 0,
      stage: 'seed',
    }
    setTopicForm((prev) => ({ ...prev, name: '', keywords: '' }))
    setSubjectsData((prev) => ({
      ...prev,
      subjects: (prev.subjects || []).map((s) =>
        s.id === subjId ? { ...s, topics: [...(s.topics || []), optimisticTopic] } : s
      ),
      topics: [...(prev.topics || []), optimisticTopic],
    }))
    showFlash(`Added "${name}".`)
    try {
      const created = await api.createTopic({ subject_id: subjId, name, keywords: optimisticTopic.keywords })
      setSelectedTopicId(String(created.id))
      setSubjectsData((prev) => ({
        ...prev,
        subjects: (prev.subjects || []).map((s) =>
          s.id === subjId
            ? { ...s, topics: (s.topics || []).map((t) => (t.id === tempId ? created : t)) }
            : s
        ),
        topics: (prev.topics || []).map((t) => (t.id === tempId ? created : t)),
      }))
      loadAllData().catch(() => {})
    } catch (err) {
      loadAllData().catch(() => {})
      showFlash(err.message, 'error')
    }
  }

  
  function startEditSubject(subject) {
    setEditingSubjectId(subject.id)
    setEditSubjectForm({ name: subject.name || '', exam_date: subject.exam_date || '' })
  }

  async function handleSaveSubject(e, subjectId) {
    e.preventDefault()
    const snapshot = subjectsData
    setEditingSubjectId(null)
    setSubjectsData((prev) => ({
      ...prev,
      subjects: (prev.subjects || []).map((s) =>
        s.id === subjectId ? { ...s, name: editSubjectForm.name, exam_date: editSubjectForm.exam_date || null } : s
      ),
    }))
    showFlash('Subject updated.')
    try {
      await api.updateSubject(subjectId, editSubjectForm)
      loadAllData().catch(() => {})
    } catch (err) {
      setSubjectsData(snapshot)
      showFlash(err.message, 'error')
    }
  }

  async function handleDeleteSubject(subject) {
    const count = subject.topics?.length || 0
    const msg = count > 0
      ? `Delete "${subject.name}" and its ${count} topic(s)? This cannot be undone.`
      : `Delete "${subject.name}"?`
    if (!window.confirm(msg)) return
    const snapshot = subjectsData
    if (editingSubjectId === subject.id) setEditingSubjectId(null)
    setSubjectsData((prev) => ({
      ...prev,
      subjects: (prev.subjects || []).filter((s) => s.id !== subject.id),
      topics: (prev.topics || []).filter((t) => t.subject_id !== subject.id),
    }))
    setTasks((prev) => prev.filter((t) => t.subject_id !== subject.id))
    showFlash(`Deleted "${subject.name}".`)
    try {
      await api.deleteSubject(subject.id)
      loadAllData().catch(() => {})
    } catch (err) {
      setSubjectsData(snapshot)
      loadAllData().catch(() => {})
      showFlash(err.message, 'error')
    }
  }

  function startEditTopic(topic, fallbackSubjectId) {
    setEditingTopicId(topic.id)
    setEditTopicForm({
      subject_id: String(topic.subject_id || fallbackSubjectId || ''),
      name: topic.name || '',
      keywords: topic.keywords || '',
    })
  }

  async function handleSaveTopic(e, topicId) {
    e.preventDefault()
    const snapshot = subjectsData
    setEditingTopicId(null)
    setSubjectsData((prev) => ({
      ...prev,
      subjects: (prev.subjects || []).map((s) => ({
        ...s,
        topics: (s.topics || []).map((t) =>
          t.id === topicId ? { ...t, name: editTopicForm.name, keywords: editTopicForm.keywords } : t
        ),
      })),
      topics: (prev.topics || []).map((t) =>
        t.id === topicId ? { ...t, name: editTopicForm.name, keywords: editTopicForm.keywords } : t
      ),
    }))
    showFlash('Topic updated.')
    try {
      await api.updateTopic(topicId, editTopicForm)
      loadAllData().catch(() => {})
    } catch (err) {
      setSubjectsData(snapshot)
      showFlash(err.message, 'error')
    }
  }

  async function handleDeleteTopic(topic) {
    if (!window.confirm(`Delete topic "${topic.name}"? This cannot be undone.`)) return
    const snapshot = subjectsData
    if (editingTopicId === topic.id) setEditingTopicId(null)
    setSubjectsData((prev) => ({
      ...prev,
      subjects: (prev.subjects || []).map((s) => ({
        ...s,
        topics: (s.topics || []).filter((t) => t.id !== topic.id),
      })),
      topics: (prev.topics || []).filter((t) => t.id !== topic.id),
    }))
    showFlash(`Deleted "${topic.name}".`)
    try {
      await api.deleteTopic(topic.id)
      loadAllData().catch(() => {})
    } catch (err) {
      setSubjectsData(snapshot)
      loadAllData().catch(() => {})
      showFlash(err.message, 'error')
    }
  }

  async function handleAddTask(e) {
    e.preventDefault()
    const title = taskForm.title.trim()
    if (!title) return
    const subjId = taskForm.subject_id ? Number(taskForm.subject_id) : null
    const subj = subjId ? (subjectsData.subjects || []).find((s) => s.id === subjId) : null
    const tempId = -Date.now()
    const optimistic = {
      id: tempId,
      title,
      subject_id: subjId,
      subject_name: subj?.name || null,
      due_date: taskForm.due_date || null,
      done: false,
      overdue: false,
    }
    setTaskForm({ title: '', subject_id: '', due_date: '' })
    setTasks((prev) => [optimistic, ...prev])
    showFlash('Task saved.')
    try {
      const res = await api.createTask({ title, subject_id: subjId || '', due_date: optimistic.due_date || '' })
      if (res?.tasks) setTasks(res.tasks)
      loadAllData().catch(() => {})
    } catch (err) {
      setTasks((prev) => prev.filter((t) => t.id !== tempId))
      showFlash(err.message, 'error')
    }
  }

  async function handleToggleTask(taskId) {
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t))
    )
    try {
      const res = await api.toggleTask(taskId)
      if (res?.tasks) setTasks(res.tasks)
      if (res?.garden) {
        setDashboard((prev) => (prev ? { ...prev, garden: res.garden } : prev))
      }
      loadAllData().catch(() => {})
    } catch (err) {
      loadAllData().catch(() => {})
      showFlash(err.message, 'error')
    }
  }

  async function handleStopFocus() {
    const topicId = selectedTopicId || subjectsData.topics?.[0]?.id
    if (!topicId) return
    setTimerRunning(false)
    setPausedByTab(false)
    try {
      await api.logFocus({ topic_id: Number(topicId), focused_seconds: timerSeconds })
      setTimerSeconds(0)
      setTimerStatus('')
      await loadAllData()
      openTeachForTopic(topicId, true)
    } catch (err) {
      showFlash(err.message, 'error')
    }
  }

  async function handleTeachSubmit(e) {
    e?.preventDefault()
    const topicId = selectedTopicId || subjectsData.topics?.[0]?.id
    const trimmed = teachText.trim()
    if (!topicId || !trimmed || teachBusy) return
    setTeachBusy(true)
    try {
      const payload = { topic_id: Number(topicId), student_text: trimmed }
      if (selectedTaskId) payload.task_id = Number(selectedTaskId)
      const res = await api.teach(payload)
      setTeachResult(res)
      setTeachHistory((prev) => [...prev, { studentText: trimmed, res }])
      setTeachText('')
      setPopId(res.pop_id)
      if (res.old_stage && res.new_stage && res.old_stage !== res.new_stage) {
        setStageTransition({ topicId: res.topic_id, fromStage: res.old_stage, toStage: res.new_stage })
        setTimeout(() => setStageTransition(null), 1800)
      }
      await loadAllData()
      if (res.task_completed && res.completed_task_title) {
        showFlash(`Checked off "${res.completed_task_title}"! ${res.topic_name} grew to ${Math.round(res.growth_pct)}% (${res.done_tasks}/${res.total_tasks} tasks).`)
        setSelectedTaskId('')
      } else if (res.task_id && res.result?.score < 50) {
        showFlash(`Score ${res.result.score}/100 — add a bit more detail so Bleep can check off this task.`, 'info')
      }
    } catch (err) {
      showFlash(err.message, 'error')
    } finally {
      setTeachBusy(false)
    }
  }

  async function handleAddTopicTask(e, topicId, subjectId) {
    e.preventDefault()
    const raw = workTaskForms[topicId] || { title: '', due_date: '' }
    if (!raw.title.trim()) return
    try {
      await api.createTask({
        title: raw.title.trim(),
        topic_id: topicId,
        subject_id: subjectId,
        due_date: raw.due_date || null,
      })
      setWorkTaskForms((p) => ({ ...p, [topicId]: { title: '', due_date: '' } }))
      await loadAllData()
      showFlash('Task added to chapter.')
    } catch (err) {
      showFlash(err.message, 'error')
    }
  }

  async function handleSaveTaskRename(e, taskId) {
    e.preventDefault()
    if (!editTaskTitle.trim()) return
    try {
      await api.updateTask(taskId, { title: editTaskTitle.trim() })
      setEditingTaskId(null)
      await loadAllData()
      showFlash('Task updated.')
    } catch (err) {
      showFlash(err.message, 'error')
    }
  }

  async function handleDeleteWorkTask(task) {
    if (!window.confirm(`Delete task "${task.title}"?`)) return
    try {
      await api.deleteTask(task.id)
      await loadAllData()
      showFlash(`Deleted "${task.title}".`)
    } catch (err) {
      showFlash(err.message, 'error')
    }
  }

  async function handleSaveProfile(e) {
    e.preventDefault()
    try {
      const res = await api.updateProfile(profileForm)
      setUser(res.user)
      syncUserForms(res.user)
      showFlash('Profile saved.')
    } catch (err) {
      showFlash(err.message, 'error')
    }
  }

  async function handleDeleteAccount(e) {
    e.preventDefault()
    if (deleteConfirm.trim() !== 'DELETE') {
      showFlash('Type DELETE to confirm account deletion.', 'error')
      return
    }
    setDeleteBusy(true)
    try {
      const uid = user?.id
      await api.deleteAccount({ confirm: deleteConfirm.trim(), password: deletePassword })
      if (uid) {
        try {
          window.localStorage.removeItem('sproutly_bootstrap_v1:' + uid)
          window.localStorage.removeItem('sproutly_nested_work_v1:' + uid)
          window.localStorage.removeItem('sproutly_bleep_chat_v1:' + uid)
        } catch {}
      }
      setUser(null)
      setDashboard(null)
      setDeleteConfirm('')
      setDeletePassword('')
      showFlash('Your account has been permanently deleted.')
      window.location.href = '/welcome/'
    } catch (err) {
      showFlash(err.message || 'Could not delete account.', 'error')
    } finally {
      setDeleteBusy(false)
    }
  }

  async function handleSaveSettings(e) {
    e.preventDefault()
    try {
      const res = await api.updateSettings(settingsForm)
      setUser(res.user)
      syncUserForms(res.user)
      showFlash('Preferences saved.')
    } catch (err) {
      showFlash(err.message, 'error')
    }
  }

  if (authLoading) {
    return (
      <div className="sprout-splash" role="status" aria-live="polite" aria-label="Loading Sproutly">
        <div className="sprout-splash-inner">
          <div className="sprout-splash-stage" aria-hidden="true">
            <div className="sprout-splash-halo" />
            <div className="sprout-splash-badge">
              <svg width="38" height="38" viewBox="0 0 40 40" fill="none">
                <circle className="sp-soil" cx="20" cy="31" r="4" fill="currentColor" fillOpacity="0.95" />
                <path className="sp-stem" d="M20 31V17" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
                <path className="sp-leaf-l" d="M20 22C13.5 22 9.5 17.5 9.5 11.5C15.5 11.5 20 15.5 20 22Z" fill="currentColor" />
                <path className="sp-leaf-r" d="M20 19C26.5 19 30.5 14.5 30.5 8.5C24.5 8.5 20 12.5 20 19Z" fill="#b6f263" />
              </svg>
            </div>
          </div>
          <span className="sprout-splash-name">Sproutly</span>
          <div className="sprout-splash-track" aria-hidden="true">
            <div className="sprout-splash-bar" />
          </div>
        </div>
      </div>
    )
  }

  const gardenHealth = dashboard?.garden?.health ?? 1
  const gardenHealthLabel =
    gardenHealth > 0.66 ? 'Thriving' : gardenHealth > 0.4 ? 'Review soon' : 'Wilting'
  const primaryNavItems = PRIMARY_NAV_IDS.map((id) => ALL_ROUTES.find((r) => r.id === id))

  return (
    <div className={`site-shell ${!user ? 'is-auth' : ''}`}>
      <div className={`page-curtain ${transitionPhase}`} aria-hidden="true">
        <div className="page-curtain-accent" />
        <div className="page-curtain-main">
          <div className="page-curtain-badge">
            <BrandLogo />
          </div>
        </div>
      </div>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="site-header">
        <div key={`route-bar-${view}`} className="route-progress-bar" aria-hidden="true" />
        <div className="content-container header-bar">
          <a href="/" className="brand-link" onClick={(e) => handleNavClick(e, 'today')}>
            <span className="brand-mark">
              <BrandLogo />
            </span>
            <span>Sproutly</span>
          </a>

          {user && (
            <nav className="primary-navigation" aria-label="Main navigation">
              <ul className="nav-list">
                {primaryNavItems.map((item) => (
                  <li key={item.id}>
                    <a
                      href={item.path}
                      className="nav-anchor"
                      aria-current={view === item.id ? 'page' : undefined}
                      onClick={(e) => handleNavClick(e, item.id)}
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          {user && (
            <div className="header-utility">
              <NotificationsMenu dashboard={dashboard} subjectsData={subjectsData} onNavigate={navigate} onOpenTeach={openTeachForTopic} />
              <AvatarMenu user={user} onNavigate={navigate} onLogout={handleLogout} />
            </div>
          )}
        </div>
      </header>

      <main id="main-content" data-view={view} className={user && view === 'garden' ? 'pure-garden-main' : 'page-main'}>
        <div className={user && view === 'garden' ? 'content-container' : 'content-container stack-lg'}>
          {flash && (
            <div
              key={flash.id || flash.text}
              className={`notice ${flash.tone === 'error' ? 'error' : 'notice-auto-fade'}`}
              role={flash.tone === 'error' ? 'alert' : 'status'}
              aria-live={flash.tone === 'error' ? 'assertive' : 'polite'}
            >
              <span>{flash.text}</span>
              <button
                type="button"
                className="notice-close"
                onClick={() => setFlash(null)}
                aria-label="Dismiss notification"
              >
                ×
              </button>
            </div>
          )}

          {!user ? (
            <div className="page-stage auth-page">
              <section className="auth-hero" aria-labelledby="landing-title">
                <div className="auth-hero-copy">
                  <h1 id="landing-title" className="auth-display">
                    Study planner built like a{' '}
                    <span className="auth-highlight">living garden</span>
                  </h1>
                  <p className="auth-lead">
                    Organize topics, run focus blocks that pause when you leave the tab, and explain ideas back to Bleep so your memory stays fresh.
                  </p>

                  <div className="auth-media-row">
                    <div className="auth-mascot-stage" aria-hidden="true">
                      <div className="auth-mascot-wrap">
                        <img
                          src="/meditating-sprout.png"
                          alt=""
                          className="auth-mascot"
                          width="340"
                          height="236"
                          draggable="false"
                        />
                        <span className="auth-mascot-shadow" />
                      </div>
                    </div>

                    <ul className="auth-pillars" aria-label="How Sproutly works">
                      <li>
                        <span className="auth-pillar-icon" aria-hidden="true">
                          <SproutOutlineIcon />
                        </span>
                        <div>
                          <strong>Living topics</strong>
                          <p>Sprouts grow as you review.</p>
                        </div>
                      </li>
                      <li>
                        <span className="auth-pillar-icon" aria-hidden="true">
                          <ClockIcon />
                        </span>
                        <div>
                          <strong>Focused sessions</strong>
                          <p>Auto-pauses if you switch tabs.</p>
                        </div>
                      </li>
                      <li>
                        <span className="auth-pillar-icon" aria-hidden="true">
                          <ChatIcon />
                        </span>
                        <div>
                          <strong>Teach Bleep</strong>
                          <p>Explain ideas to boost recall.</p>
                        </div>
                      </li>
                    </ul>
                  </div>
                </div>

                <section className="auth-card" aria-labelledby="auth-heading">
                  <div
                    className="auth-segmented"
                    role="tablist"
                    aria-label="Authentication mode"
                    data-mode={authMode}
                  >
                    <span className="auth-seg-thumb" aria-hidden="true" />
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authMode === 'login'}
                      className={`auth-seg-btn ${authMode === 'login' ? 'active' : ''}`}
                      onClick={() => setAuthMode('login')}
                    >
                      Sign in
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authMode === 'register'}
                      className={`auth-seg-btn ${authMode === 'register' ? 'active' : ''}`}
                      onClick={() => setAuthMode('register')}
                    >
                      Create account
                    </button>
                  </div>

                  <div key={`head-${authMode}`} className="auth-card-head auth-swap">
                    <h2 id="auth-heading" className="auth-card-title">
                      {authMode === 'login' ? 'Welcome back' : 'Start your garden'}
                    </h2>
                    <p className="auth-card-sub">
                      {authMode === 'login'
                        ? 'Enter your details to continue studying.'
                        : 'Create your account in a few seconds.'}
                    </p>
                  </div>

                  <form className="form-stack" onSubmit={handleAuthSubmit}>
                    <div className="field">
                      <label htmlFor="auth-username">
                        {authMode === 'login' ? 'Username or email' : 'Username'}
                      </label>
                      <input
                        id="auth-username"
                        type="text"
                        required
                        className="form-control"
                        autoComplete="username"
                        placeholder={authMode === 'login' ? 'Enter username or email' : 'Choose a username'}
                        value={authForm.username}
                        onChange={(e) => setAuthForm((p) => ({ ...p, username: e.target.value }))}
                      />
                    </div>

                    {authMode === 'register' && (
                      <>
                        <div className="field auth-field-reveal">
                          <label htmlFor="auth-email">Email address</label>
                          <input
                            id="auth-email"
                            type="email"
                            required
                            className="form-control"
                            autoComplete="email"
                            placeholder="you@university.edu"
                            value={authForm.email}
                            onChange={(e) => setAuthForm((p) => ({ ...p, email: e.target.value }))}
                          />
                        </div>
                        <div className="field auth-field-reveal">
                          <label htmlFor="auth-gender">Gender (optional)</label>
                          <select
                            id="auth-gender"
                            className="form-control"
                            value={authForm.gender}
                            onChange={(e) => setAuthForm((p) => ({ ...p, gender: e.target.value }))}
                          >
                            <option value="">Prefer not to say</option>
                            <option value="Female">Female</option>
                            <option value="Male">Male</option>
                            <option value="Non-binary">Non-binary</option>
                            <option value="Other">Other</option>
                          </select>
                        </div>
                        <div className="field auth-field-reveal">
                          <label htmlFor="auth-avatar">Profile photo (optional)</label>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                            <div style={{ width: 42, height: 42, borderRadius: 999, background: '#f2f3f5', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: '#71717a', fontSize: '0.75rem', fontWeight: 600 }}>
                              {authForm.avatar_url ? <img src={authForm.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : 'Pic'}
                            </div>
                            <input
                              id="auth-avatar"
                              type="file"
                              accept="image/*"
                              className="form-control"
                              style={{ padding: '0.4rem 0.6rem', fontSize: '0.84rem' }}
                              onChange={async (e) => {
                                const file = e.target.files?.[0]
                                if (!file) return
                                try {
                                  const dataUrl = await resizeAvatarFile(file)
                                  setAuthForm((p) => ({ ...p, avatar_url: dataUrl }))
                                } catch {}
                              }}
                            />
                          </div>
                        </div>
                      </>
                    )}

                    <div className="field">
                      <label htmlFor="auth-password">Password</label>
                      <input
                        id="auth-password"
                        type="password"
                        required
                        className="form-control"
                        autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                        placeholder="Enter password"
                        value={authForm.password}
                        onChange={(e) => setAuthForm((p) => ({ ...p, password: e.target.value }))}
                      />
                    </div>

                    <button
                      type="submit"
                      className="btn-primary auth-submit"
                      disabled={authBusy}
                    >
                      {authBusy ? 'Please wait…' : authMode === 'login' ? 'Sign in' : 'Create account'}
                    </button>
                  </form>

                  <div className="auth-divider" aria-hidden="true">
                    <span>or continue with</span>
                  </div>

                  <div className="auth-oauth-row">
                    <a
                      href="/accounts/google/login/?process=login"
                      className="auth-oauth-btn"
                      aria-label="Continue with Google"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                        <path fill="#34A853" d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.49 1.16-4.22 1.16-3.25 0-6.01-2.19-7-5.15H.99v3.14C3 21.14 7.17 24 12 24Z" />
                        <path fill="#FBBC05" d="M5 14c-.25-.73-.39-1.51-.39-2.3s.14-1.57.39-2.3V6.26H.99C.36 7.52 0 8.95 0 10.5s.36 2.98.99 4.24L5 14Z" />
                        <path fill="#EA4335" d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.17 0 3 2.86.99 6.26L5 9.4c.99-2.96 3.75-4.65 7-4.65Z" />
                      </svg>
                      <span>Google</span>
                    </a>
                    <a
                      href="/accounts/github/login/?process=login"
                      className="auth-oauth-btn"
                      aria-label="Continue with GitHub"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55 0-.27-.01-1.17-.02-2.12-3.2.69-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.06 11.06 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.25 5.67.41.35.78 1.05.78 2.12 0 1.53-.01 2.76-.01 3.14 0 .31.21.67.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
                      </svg>
                      <span>GitHub</span>
                    </a>
                  </div>

                  <p className="auth-legal-note">
                    By continuing, you agree to our{' '}
                    <a href="/terms/" target="_blank" rel="noopener noreferrer">Terms</a>
                    {' '}and{' '}
                    <a href="/privacy/" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.
                  </p>
                </section>
              </section>
            </div>
          ) : (
            <div key={view} className={`page-stage ${view === 'garden' ? 'page-stage-garden' : ''}`}>
              {view === 'today' && (
                <div className="stack-lg">
                  <div className="page-header">
                    <div>
                      <h1 className="page-title">Today</h1>
                      <p className="page-lead">
                        Ranked by recall freshness and upcoming deadlines.
                      </p>
                    </div>
                    <div className="action-row">
                      
                      
                    </div>
                  </div>

                  <dl className="kpi-strip">
                    <div className="kpi-tile highlight">
                      <dt>Focus this week</dt>
                      <dd>{dashboard?.week_minutes ?? 0} min</dd>
                    </div>
                    <div className="kpi-tile">
                      <dt>Tasks done</dt>
                      <dd>
                        {dashboard?.tasks_done ?? 0} / {dashboard?.tasks_total ?? 0}
                      </dd>
                    </div>
                    <div className="kpi-tile">
                      <dt>Garden health</dt>
                      <dd>{Math.round(gardenHealth * 100)}%</dd>
                    </div>
                  </dl>

                  <div className="dashboard-grid">
                    <div className="dashboard-main stack-md">
                      <section className="garden-section stack-sm" aria-labelledby="home-garden-heading">
                        <div className="spread-row">
                          <h2 id="home-garden-heading" className="section-heading">Study garden</h2>
                          <div className="action-row">
                            
                            
                          </div>
                        </div>

                        <GardenScene
                          data={dashboard?.garden}
                          userId={user?.id}
                          popId={popId}
                          stageTransition={stageTransition}
                          highlightNext={highlightNext}
                          onPlant={(id) => String(id).startsWith('task-') ? navigate('work') : openInspectTopic(id)}
                        />

                        

                        {highlightNext && dashboard?.garden?.why && (
                          <div className="notice" role="status">
                            <span>{dashboard.garden.why}</span>
                          </div>
                        )}

                        {inspectedTopic && (
                          <div className="panel stack-sm" role="region" aria-label="Plant inspect">
                            <div className="panel-head">
                              <div>
                                <p className="record-meta">{inspectedTopic.subjectName} · {inspectedTopic.stage}</p>
                                <h3 className="panel-title">{inspectedTopic.name} ({Math.round((inspectedTopic.freshness ?? 0) * 100)}% fresh)</h3>
                              </div>
                              <button type="button" className="btn-secondary btn-sm" onClick={() => setInspectedTopic(null)}>Close</button>
                            </div>
                            <p className="record-meta">{inspectedTopic.evidence}</p>
                            <div className="action-row">
                              <button type="button" className="btn-primary btn-sm" onClick={() => { const id = inspectedTopic.id; setInspectedTopic(null); openTeachForTopic(id, true) }}>
                                Teach Bleep
                              </button>
                              <button type="button" className="btn-secondary btn-sm" onClick={() => { const id = inspectedTopic.id; setInspectedTopic(null); openFocusForTopic(id) }}>
                                Focus
                              </button>
                            </div>
                          </div>
                        )}

                        
                      </section>
                    </div>

                    <aside className="dashboard-aside stack-md" aria-label="Study plan and activity">
                      <section className="panel stack-sm" aria-labelledby="priorities-heading">
                        <div className="panel-header spread-row" style={{ marginBottom: 0 }}>
                          <h2 id="priorities-heading" className="section-heading">Priority queue</h2>
                          <span className="status-badge info">
                            {dashboard?.today_items?.length ?? 0} queued
                          </span>
                        </div>

                        {dashboard?.today_items?.length ? (
                          <ul className="record-list">
                            {dashboard.today_items.map((item, idx) => (
                              <li key={idx} className="spread-row dashboard-queue-item">
                                <div>
                                  <p className="record-title">{item.title}</p>
                                  <p className="record-meta">{item.reason}</p>
                                </div>
                                <button
                                  type="button"
                                  className="btn-primary btn-sm"
                                  onClick={() =>
                                    item.topic_id
                                      ? openTeachForTopic(item.topic_id)
                                      : navigate(item.action_view || 'work')
                                  }
                                >
                                  {item.topic_id ? 'Teach' : 'Open'}
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="record-meta">
                            Nothing urgent today. Your plants are healthy and all tasks are caught up.
                          </p>
                        )}
                      </section>

                      <section className="panel stack-sm" aria-label="Garden journal">
                        <div className="panel-header spread-row" style={{ marginBottom: 0 }}>
                          <h3 className="panel-title">Garden journal</h3>
                          <a href="/progress" className="inline-link" style={{ fontSize: '0.82rem' }} onClick={(e) => handleNavClick(e, 'progress')}>
                            Progress
                          </a>
                        </div>
                        {dashboard?.garden?.journal?.length ? (
                          <ul className="dashboard-journal-list">
                            {dashboard.garden.journal.map((entry, idx) => (
                              <li key={`${entry.kind}-${idx}`} className="record-meta">
                                <strong>{entry.title}</strong> ({entry.date}): {entry.detail}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="record-meta">No milestones yet — tend your plants to record your first entry.</p>
                        )}
                      </section>

                      <nav className="panel dashboard-quick-nav" aria-label="Quick access">
                        <h3 className="panel-title">Quick access</h3>
                        <div className="dashboard-quick-links">
                          <a href="/work" className="dashboard-quick-link" onClick={(e) => handleNavClick(e, 'work')}>
                            <span>My work</span>
                            <span aria-hidden="true">→</span>
                          </a>
                          <a href="/progress" className="dashboard-quick-link" onClick={(e) => handleNavClick(e, 'progress')}>
                            <span>Progress</span>
                            <span aria-hidden="true">→</span>
                          </a>
                          <a href="/subjects" className="dashboard-quick-link" onClick={(e) => handleNavClick(e, 'subjects')}>
                            <span>Subjects</span>
                            <span aria-hidden="true">→</span>
                          </a>
                        </div>
                      </nav>
                    </aside>
                  </div>
                </div>
              )}

              {view === 'garden' && (
                <div style={{ width: '100%', maxWidth: 1120, margin: '0 auto', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div className="stack-md" style={{ width: '100%', minWidth: 0 }}>
                    <GardenScene
                      data={dashboard?.garden}
                      userId={user?.id}
                      popId={popId}
                      stageTransition={stageTransition}
                      highlightNext={false}
                      pure={true}
                      onPlant={(id) => String(id).startsWith('task-') ? navigate('work') : openInspectTopic(id)}
                    />
                    {inspectedTopic && (
                      <div className="panel stack-sm" role="region" aria-label="Plant inspect">
                        <div className="panel-head">
                          <div>
                            <p className="record-meta">{inspectedTopic.subjectName} · {inspectedTopic.stage}</p>
                            <h3 className="panel-title">{inspectedTopic.name} ({Math.round((inspectedTopic.freshness ?? 0) * 100)}% fresh)</h3>
                          </div>
                          <button type="button" className="btn-secondary btn-sm" onClick={() => setInspectedTopic(null)}>Close</button>
                        </div>
                        <p className="record-meta">{inspectedTopic.evidence}</p>
                        <div className="action-row">
                          <button type="button" className="btn-primary btn-sm" onClick={() => { const id = inspectedTopic.id; setInspectedTopic(null); openTeachForTopic(id, true) }}>
                            Teach Bleep
                          </button>
                          <button type="button" className="btn-secondary btn-sm" onClick={() => { const id = inspectedTopic.id; setInspectedTopic(null); openFocusForTopic(id) }}>
                            Focus
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                </div>
              )}

              {view === 'focus' && (
                <div style={{ maxWidth: '560px', margin: '0 auto', width: '100%' }} className="stack-md">
                  <div className="page-header">
                    <div>
                      <h1 className="page-title">Focus timer</h1>
                      <p className="page-lead">
                        {autoPauseOnTabLeave
                          ? ''
                          : 'Keeps running even if you switch tabs.'}
                      </p>
                    </div>
                  </div>

                  {subjectsData.topics?.length ? (
                    <section className="panel stack-md" aria-label="Focus session controls">
                      <div className="field">
                        <label htmlFor="focus-topic">Topic</label>
                        <TopicPicker
                          topics={subjectsData.topics}
                          value={selectedTopicId}
                          onChange={setSelectedTopicId}
                          buttonId="focus-topic"
                        />
                      </div>

                      <div className="timer-face" data-running={timerRunning ? 'true' : 'false'} aria-live="off">
                        <p className="timer-clock" style={{ fontVariantNumeric: "tabular-nums" }}>{formatClock(timerSeconds)}<span style={{ fontSize: "0.52em", opacity: 0.55 }}>.{String(timerMs).padStart(2, "0")}</span></p>
                        {timerStatus && <p className="record-meta" style={{ marginTop: '0.5rem' }}>{timerStatus}</p>}
                      </div>

                      <label className="checkbox-row" style={{ justifyContent: 'center' }}>
                        <input
                          type="checkbox"
                          checked={autoPauseOnTabLeave}
                          onChange={(e) => {
                            const next = e.target.checked
                            setAutoPauseOnTabLeave(next)
                            if (!timerRunning) {
                              setTimerStatus(
                                next
                                  ? ''
                                  : 'Timer will keep running if you switch tabs.'
                              )
                            }
                          }}
                        />
                        <span className="record-meta">Auto-pause when leaving this tab</span>
                      </label>

                      <div className="action-row" style={{ justifyContent: 'center' }}>
                        <button
                          type="button"
                          className="btn-primary"
                          disabled={timerRunning}
                          onClick={() => {
                            setPausedByTab(false)
                            setTimerRunning(true)
                            setTimerStatus('Focusing now.')
                          }}
                        >
                          <ClockIcon />
                          <span>Start</span>
                        </button>
                        <button type="button" className="btn-secondary" onClick={handleStopFocus}>
                          Stop and teach check
                        </button>
                      </div>
                    </section>
                  ) : (
                    <section className="panel stack-sm">
                      <p className="record-meta">Add a subject and topic first.</p>
                      <div>
                        <a href="/subjects" className="btn-primary btn-sm" onClick={(e) => handleNavClick(e, 'subjects')}>
                          Add a subject
                        </a>
                      </div>
                    </section>
                  )}
                </div>
              )}

              {view === 'teach' && (() => {
                const activeTopic =
                  (subjectsData.topics || []).find((t) => String(t.id) === String(selectedTopicId || subjectsData.topics?.[0]?.id)) ||
                  null
                const topicTasks = activeTopic?.tasks || []
                const keywordHints = (activeTopic?.keywords || '')
                  .split(',')
                  .map((k) => k.trim())
                  .filter(Boolean)
                  .slice(0, 6)
                const starterPrompts = [
                  'The main idea is ',
                  'It works because ',
                  'For example, ',
                ]

                return (
                  <div style={{ maxWidth: '740px', margin: '0 auto', width: '100%' }} className="stack-md">
                    

                    {subjectsData.topics?.length ? (
                      <section className="chat-shell" aria-label="Study buddy chat with Bleep">
                        <div style={{ display: 'flex', justifyContent: 'center', padding: '14px 16px 6px' }}>
                          <div style={{ width: '100%', maxWidth: '300px' }}>
                            <TopicPicker
                              topics={subjectsData.topics}
                              value={selectedTopicId}
                              buttonId="teach-topic"
                              onChange={(id) => {
                                setSelectedTopicId(id)
                                setSelectedTaskId('')
                                setTeachHistory([])
                                setTeachResult(null)
                              }}
                            />
                          </div>
                        </div>

                        

                        <div className="chat-messages">
                          <div className="chat-row bleep">
                            <span className="record-meta">Bleep</span>
                            <div className="chat-bubble stack-sm">
                              <p style={{ margin: 0 }}>
                                Explain <strong>{activeTopic?.name}</strong> in your own words — even 2–3 simple sentences works.
                              </p>

                              </div>
                          </div>

                          {teachHistory.map((turn, idx) => (
                            <div key={idx} className="stack-sm">
                              <div className="chat-row user">
                                <span className="record-meta">You</span>
                                <div className="chat-bubble">
                                  <p style={{ margin: 0 }}>{turn.studentText}</p>
                                </div>
                              </div>

                              <div className="chat-row bleep">
                                <span className="record-meta">Bleep</span>
                                <div className="chat-bubble stack-sm">
                                  <div className="spread-row" style={{ gap: '0.5rem' }}>
                                    <span className="status-badge healthy tabular">
                                      Score: {turn.res.result.score}/100
                                    </span>
                                    <span className={`status-badge ${turn.res.result.mode === 'live' ? 'healthy' : 'info'}`}>
                                      {turn.res.result.mode === 'live' ? 'Live AI' : 'Rules mode'}
                                    </span>
                                  </div>

                                  <p style={{ margin: 0 }}>{turn.res.result.reply}</p>

                                  {turn.res.result.missed?.length ? (
                                    <div>
                                      <span className="record-meta" style={{ display: 'block' }}>
                                        Missed ideas (tap to add in your next reply):
                                      </span>
                                      <div className="chat-chips">
                                        {turn.res.result.missed.map((idea) => (
                                          <button
                                            key={idea}
                                            type="button"
                                            className="chat-chip"
                                            onClick={() =>
                                              setTeachText((prev) =>
                                                prev.trim() ? `${prev.trim()} ${idea}` : `${idea} works by `
                                              )
                                            }
                                          >
                                            + {idea}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  ) : (
                                    <p className="record-meta" style={{ margin: 0, color: '#1f6b43', fontWeight: 600 }}>
                                      You covered every key idea!
                                    </p>
                                  )}

                                  <p className="record-meta" style={{ margin: 0, fontSize: '0.75rem' }}>
                                    AI can make mistakes - check important facts with your textbook or teacher.
                                  </p>

                                  <div>
                                    <a
                                      href="/garden"
                                      className="btn-accent btn-sm"
                                      onClick={(e) => handleNavClick(e, 'garden')}
                                    >
                                      View plant recovery in Garden →
                                    </a>
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}

                          {teachBusy && (
                            <div className="chat-row bleep">
                              <span className="record-meta">Bleep</span>
                              <div className="chat-bubble">
                                <p className="record-meta" style={{ margin: 0 }}>Reading your explanation…</p>
                              </div>
                            </div>
                          )}
                        </div>

                        {keywordHints.length > 0 && (
                          <div style={{ padding: '0 16px 8px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                              <button
                                type="button"
                                className="btn-ghost btn-sm"
                                style={{ padding: '2px 10px', fontSize: 12 }}
                                onClick={() => setShowTeachHints((v) => !v)}
                              >
                                {showTeachHints ? 'Hide hints' : 'Hints'}
                              </button>
                            </div>
                            {showTeachHints && (
                              <div className="chat-chips">
                                {keywordHints.map((kw) => (
                                  <button
                                    key={kw}
                                    type="button"
                                    className="chat-chip"
                                    onClick={() =>
                                      setTeachText((prev) =>
                                        prev.trim() ? `${prev.trim()} ${kw}` : `${kw}: `
                                      )
                                    }
                                  >
                                    + {kw}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                        <form className="chat-composer" onSubmit={handleTeachSubmit}>
                          <textarea
                            id="teach-text"
                            rows={2}
                            required
                            placeholder={`Explain ${activeTopic?.name || 'this topic'} to Bleep... (Enter to send)`}
                            value={teachText}
                            onChange={(e) => setTeachText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault()
                                handleTeachSubmit()
                              }
                            }}
                          />
                          <button type="submit" className="btn-primary" disabled={teachBusy || !teachText.trim()}>
                            <ChatIcon />
                            <span>{teachBusy ? 'Checking…' : 'Send'}</span>
                          </button>
                        </form>
                      </section>
                    ) : (
                      <section className="panel stack-sm">
                        <p className="record-meta">No topics yet.</p>
                        <div>
                          <a href="/work" className="btn-primary btn-sm" onClick={(e) => handleNavClick(e, 'work')}>
                            Go to My work
                          </a>
                        </div>
                      </section>
                    )}
                  </div>
                )
              })()}

              {view === 'progress' && (
                <div className="stack-md">
                  <div className="page-header">
                    <div>
                      <h1 className="page-title">Progress</h1>
                      <p className="page-lead">Recall stats and topics needing review soon.</p>
                    </div>
                  </div>

                  <dl className="metric-grid">
                    <div className="metric-card accent">
                      <dt>Average freshness</dt>
                      <dd>{progressData?.avg_freshness_pct ?? 0}%</dd>
                    </div>
                    <div className="metric-card">
                      <dt>Tasks done</dt>
                      <dd>
                        {progressData?.tasks_done ?? 0} / {progressData?.tasks_total ?? 0}
                      </dd>
                    </div>
                    <div className="metric-card">
                      <dt>Teach attempts</dt>
                      <dd>{progressData?.teach_attempts_count ?? 0}</dd>
                    </div>
                    <div className="metric-card">
                      <dt>Best score avg</dt>
                      <dd>{progressData?.has_attempts ? `${progressData.avg_best_score}%` : '—'}</dd>
                    </div>
                  </dl>

                  <section className="panel stack-sm" aria-labelledby="weak-plants-heading">
                    <div className="panel-header" style={{ marginBottom: 0 }}>
                      <h2 id="weak-plants-heading" className="section-heading">
                        Under 50% freshness
                      </h2>
                    </div>

                    {progressData?.weak_plants?.length ? (
                      <ul className="record-list">
                        {progressData.weak_plants.map((plant) => (
                          <li key={plant.id} className="spread-row">
                            <div>
                              <p className="record-title">{plant.name}</p>
                              <p className="record-meta">{plant.subject}</p>
                            </div>
                            <div className="action-row">
                              <span className="status-badge warn tabular">{plant.freshness_pct}%</span>
                              <button type="button" className="btn-primary btn-sm" onClick={() => openTeachForTopic(plant.id)}>
                                Teach
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="record-meta">All plants are at 50% freshness or higher.</p>
                    )}
                  </section>
                </div>
              )}

              {view === 'subjects' && (
                <div className="subj-wrap">
                  <div className="subj-top">
                    <h1 className="subj-title">Subjects</h1>
                    <button
                      type="button"
                      className="subj-work-btn"
                      onClick={() => navigate('work')}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="3" width="7" height="18" rx="1.5" />
                        <rect x="14" y="3" width="7" height="11" rx="1.5" />
                      </svg>
                      <span>My work</span>
                    </button>
                  </div>

                  {subjectsData.subjects?.length ? (
                    <div className="subj-list">
                      {subjectsData.subjects.map((subject) => (
                        <section key={subject.id} className="subj-card">
                          {editingSubjectId === subject.id ? (
                            <form className="subj-edit-form" onSubmit={(e) => handleSaveSubjectEdit(e, subject.id)}>
                              <input
                                type="text"
                                required
                                className="subj-input"
                                value={editSubjectForm.name}
                                onChange={(e) => setEditSubjectForm((p) => ({ ...p, name: e.target.value }))}
                              />
                              <input
                                type="date"
                                className="subj-input"
                                value={editSubjectForm.exam_date}
                                onChange={(e) => setEditSubjectForm((p) => ({ ...p, exam_date: e.target.value }))}
                              />
                              <div className="subj-edit-actions">
                                <button type="submit" className="subj-save-btn">Save</button>
                                <button type="button" className="subj-cancel-btn" onClick={() => setEditingSubjectId(null)}>Cancel</button>
                              </div>
                            </form>
                          ) : (
                            <div className="subj-card-head">
                              <div className="subj-head-left">
                                <span className="subj-badge-icon" aria-hidden="true">
                                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                                    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                                  </svg>
                                </span>
                                <div className="subj-head-meta">
                                  <h2 className="subj-name">{subject.name}</h2>
                                  {subject.exam_date && (
                                    <span className="subj-exam-pill">
                                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                                        <rect x="3" y="4" width="18" height="18" rx="2" />
                                        <path d="M16 2v4M8 2v4M3 10h18" />
                                      </svg>
                                      {subject.exam_date}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="subj-icon-actions">
                                <button
                                  type="button"
                                  className="subj-icon-btn"
                                  aria-label="Edit subject"
                                  onClick={() => {
                                    setEditingSubjectId(subject.id)
                                    setEditSubjectForm({ name: subject.name, exam_date: subject.exam_date || '' })
                                  }}
                                >
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M12 20h9" />
                                    <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
                                  </svg>
                                </button>
                                <button
                                  type="button"
                                  className="subj-icon-btn danger"
                                  aria-label="Delete subject"
                                  onClick={() => handleDeleteSubject(subject)}
                                >
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M3 6h18" />
                                    <path d="M8 6V4h8v2" />
                                    <path d="M19 6l-1 14H6L5 6" />
                                  </svg>
                                </button>
                              </div>
                            </div>
                          )}

                          {subject.topics?.length > 0 && (
                            <div className="subj-topics">
                              {subject.topics.map((topic) => (
                                <div key={topic.id} className="subj-topic-row">
                                  {editingTopicId === topic.id ? (
                                    <form className="subj-edit-form" style={{ width: '100%' }} onSubmit={(e) => handleSaveTopicEdit(e, topic.id)}>
                                      <input
                                        type="text"
                                        required
                                        className="subj-input"
                                        placeholder="Topic name"
                                        value={editTopicForm.name}
                                        onChange={(e) => setEditTopicForm((p) => ({ ...p, name: e.target.value }))}
                                      />
                                      <input
                                        type="text"
                                        className="subj-input"
                                        placeholder="Keywords"
                                        value={editTopicForm.keywords}
                                        onChange={(e) => setEditTopicForm((p) => ({ ...p, keywords: e.target.value }))}
                                      />
                                      <div className="subj-edit-actions">
                                        <button type="submit" className="subj-save-btn">Save</button>
                                        <button type="button" className="subj-cancel-btn" onClick={() => setEditingTopicId(null)}>Cancel</button>
                                      </div>
                                    </form>
                                  ) : (
                                    <>
                                      <div className="subj-topic-head">
                                        <div className="subj-topic-info">
                                          <span className="subj-topic-icon" aria-hidden="true">
                                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                                              <path d="M12 22v-9" />
                                              <path d="M12 13C12 8 7 6 3 6c0 5 2 9 9 7Z" />
                                              <path d="M12 13c0-5 5-7 9-7 0 5-2 9-9 7Z" />
                                            </svg>
                                          </span>
                                          <div className="subj-topic-title">{topic.name}</div>
                                        </div>
                                        <span className="subj-pct tabular">{Math.round(topic.freshness * 100)}%</span>
                                      </div>

                                      {topic.keywords && (
                                        <div className="subj-topic-kw">{topic.keywords}</div>
                                      )}

                                      <div className="subj-progress-track">
                                        <div className="subj-progress-fill" style={{ width: `${Math.max(0, Math.min(100, Math.round(topic.freshness * 100)))}%` }} />
                                      </div>

                                      <div className="subj-topic-actions">
                                        <button
                                          type="button"
                                          className="subj-icon-btn teach"
                                          aria-label="Teach topic"
                                          onClick={() => openTeachForTopic(topic.id)}
                                        >
                                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                                          </svg>
                                        </button>
                                        <button
                                          type="button"
                                          className="subj-icon-btn"
                                          aria-label="Edit topic"
                                          onClick={() => {
                                            setEditingTopicId(topic.id)
                                            setEditTopicForm({
                                              name: topic.name,
                                              keywords: topic.keywords || '',
                                              subject_id: topic.subject_id || subject.id,
                                            })
                                          }}
                                        >
                                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M12 20h9" />
                                            <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
                                          </svg>
                                        </button>
                                        <button
                                          type="button"
                                          className="subj-icon-btn danger"
                                          aria-label="Delete topic"
                                          onClick={() => handleDeleteTopic(topic)}
                                        >
                                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M3 6h18" />
                                            <path d="M8 6V4h8v2" />
                                            <path d="M19 6l-1 14H6L5 6" />
                                          </svg>
                                        </button>
                                      </div>
                                    </>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </section>
                      ))}
                    </div>
                  ) : (
                    <div className="subj-empty">No subjects yet.</div>
                  )}
                </div>
              )}

              {view === 'work' && (
                <div
                  className="stack-md"
                  style={{
                    backgroundColor: '#ffffff',
                    backgroundImage: 'radial-gradient(#d4d4d8 1px, transparent 1px)',
                    backgroundSize: '22px 22px',
                    borderRadius: 18,
                    padding: '1.25rem',
                    margin: '-0.5rem -0.5rem 0',
                  }}
                >
                  <div className="page-header">
                    <div>
                      <h1 className="page-title">My work</h1>
                      
                    </div>
                  </div>

                  <div
                    className="work-board"
                    style={{
                      display: 'flex',
                      gap: '0.85rem',
                      overflowX: 'auto',
                      alignItems: 'flex-start',
                      paddingBottom: '1rem',
                      minHeight: '58vh',
                    }}
                  >
                    {(subjectsData.subjects || []).map((subject) => (
                      <section
                        key={subject.id}
                        style={{
                          flex: '0 0 280px',
                          width: 280,
                          maxWidth: 280,
                          minWidth: 0,
                          boxSizing: 'border-box',
                          background: '#f6f7f8',
                          border: '1px solid #e4e4e7',
                          borderRadius: 16,
                          padding: '0.85rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.65rem',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', padding: '0 0.15rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', minWidth: 0 }}>
                            <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: '#18181b' }}>{subject.name}</h2>
                            {subject.exam_date && (
                              <span className="status-badge info" style={{ fontSize: '0.7rem', padding: '2px 7px' }}>{subject.exam_date}</span>
                            )}
                          </div>
                          <button
                            type="button"
                            title="Delete subject"
                            aria-label="Delete subject"
                            onClick={() => handleDeleteSubject(subject)}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: '#71717a',
                              cursor: 'pointer',
                              padding: 4,
                              borderRadius: 6,
                              display: 'inline-flex',
                              alignItems: 'center',
                            }}
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M3 6h18" />
                              <path d="M8 6V4h8v2" />
                              <path d="M19 6l-1 14H6L5 6" />
                              <path d="M10 11v6" />
                              <path d="M14 11v6" />
                            </svg>
                          </button>
                        </div>

                        {(subject.topics || []).map((topic) => {
                          const tTasks = topic.tasks || []
                          const doneCnt = topic.done_tasks ?? tTasks.filter((tk) => tk.done).length
                          const totCnt = topic.total_tasks ?? tTasks.length
                          const pct = Math.round(topic.growth_pct ?? (totCnt ? (doneCnt / totCnt) * 100 : 0))
                          const share = totCnt ? (100 / totCnt).toFixed(1).replace(/\.0$/, '') : 0
                          const formVal = workTaskForms[topic.id] || { title: '', due_date: '' }
                          return (
                            <div
                              key={topic.id}
                              style={{
                                background: '#ffffff',
                                border: '1px solid #e4e4e7',
                                borderRadius: 12,
                                padding: '0.75rem',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.5rem',
                                boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.4rem' }}>
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 600, fontSize: '0.92rem', color: '#18181b', lineHeight: 1.25 }}>{topic.name}</div>
                                  <div style={{ fontSize: '0.73rem', color: '#71717a', marginTop: 2 }}>
                                    {totCnt > 0 ? `${doneCnt}/${totCnt} · ${pct}% (+${share}%)` : 'No tasks yet'}
                                  </div>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                                  <span className="status-badge tabular" style={{ fontSize: '0.68rem', padding: '2px 6px' }}>
                                    {pct === 100 ? (<span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 22v-7" /><path d="M12 3l-6 8h12L12 3z" /><path d="M12 8l-5 7h10l-5-7z" /></svg>100%</span>) : `${pct}%`}
                                  </span>
                                  <button
                                    type="button"
                                    title="Delete topic"
                                    aria-label="Delete topic"
                                    onClick={() => handleDeleteTopic(topic)}
                                    style={{
                                      border: 'none',
                                      background: 'transparent',
                                      color: '#a1a1aa',
                                      cursor: 'pointer',
                                      padding: 3,
                                      borderRadius: 6,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                    }}
                                  >
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                      <path d="M3 6h18" />
                                      <path d="M8 6V4h8v2" />
                                      <path d="M19 6l-1 14H6L5 6" />
                                    </svg>
                                  </button>
                                </div>
                              </div>

                              <div style={{ height: 5, background: '#ececef', borderRadius: 999, overflow: 'hidden' }}>
                                <div style={{ height: '100%', width: `${pct}%`, background: pct === 100 ? '#097739' : '#75b33e', transition: 'width 240ms ease' }} />
                              </div>

                              {tTasks.length > 0 && (
                                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                                  {tTasks.map((tk) => (
                                    <li
                                      key={tk.id}
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: '0.4rem',
                                        padding: '0.32rem 0.35rem',
                                        borderRadius: 8,
                                        background: tk.done ? '#f4fbee' : 'transparent',
                                      }}
                                    >
                                      {editingTaskId === tk.id ? (
                                        <form style={{ display: 'flex', width: '100%', gap: 4, alignItems: 'center' }} onSubmit={(e) => handleSaveTaskRename(e, tk.id)}>
                                          <input
                                            type="text"
                                            required
                                            autoFocus
                                            className="form-control"
                                            style={{ flex: 1, minWidth: 0, padding: '4px 8px', fontSize: '0.82rem' }}
                                            value={editTaskTitle}
                                            onChange={(e) => setEditTaskTitle(e.target.value)}
                                          />
                                          <button type="submit" className="btn-primary btn-sm" style={{ padding: '4px 8px' }}>Save</button>
                                          <button
                                            type="button"
                                            aria-label="Cancel edit"
                                            onClick={() => setEditingTaskId(null)}
                                            style={{ border: 'none', background: 'transparent', color: '#71717a', cursor: 'pointer', padding: 4 }}
                                          >
                                            ×
                                          </button>
                                        </form>
                                      ) : (
                                        <>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0, flex: 1 }}>
                                            <span style={{ fontWeight: 700, fontSize: '0.82rem', color: tk.done ? '#097739' : '#a1a1aa', flexShrink: 0 }}>
                                              {tk.done ? '✓' : '○'}
                                            </span>
                                            <span
                                              style={{
                                                fontSize: '0.84rem',
                                                color: tk.done ? '#52525b' : '#18181b',
                                                textDecoration: tk.done ? 'line-through' : 'none',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap',
                                              }}
                                              title={tk.title}
                                            >
                                              {tk.title}
                                            </span>
                                          </div>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                                            {!tk.done && (
                                              <button
                                                type="button"
                                                title={`Teach Bleep (+${share}%)`}
                                                aria-label="Teach Bleep"
                                                onClick={() => openTeachForTopic(topic.id, tk.id)}
                                                style={{
                                                  border: '1px solid #d7ecc0',
                                                  background: '#f3fce8',
                                                  color: '#097739',
                                                  cursor: 'pointer',
                                                  padding: '3px 6px',
                                                  borderRadius: 6,
                                                  fontSize: '0.72rem',
                                                  fontWeight: 600,
                                                  display: 'inline-flex',
                                                  alignItems: 'center',
                                                  gap: 3,
                                                }}
                                              >
                                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                                  <path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3z" />
                                                </svg>
                                                Teach
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              title="Edit task"
                                              aria-label="Edit task"
                                              onClick={() => { setEditingTaskId(tk.id); setEditTaskTitle(tk.title) }}
                                              style={{
                                                border: 'none',
                                                background: 'transparent',
                                                color: '#71717a',
                                                cursor: 'pointer',
                                                padding: 4,
                                                borderRadius: 6,
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                              }}
                                            >
                                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M12 20h9" />
                                                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                                              </svg>
                                            </button>
                                            <button
                                              type="button"
                                              title="Delete task"
                                              aria-label="Delete task"
                                              onClick={() => handleDeleteWorkTask(tk)}
                                              style={{
                                                border: 'none',
                                                background: 'transparent',
                                                color: '#b42318',
                                                cursor: 'pointer',
                                                padding: 4,
                                                borderRadius: 6,
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                opacity: 0.78,
                                              }}
                                            >
                                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M3 6h18" />
                                                <path d="M8 6V4h8v2" />
                                                <path d="M19 6l-1 14H6L5 6" />
                                              </svg>
                                            </button>
                                          </div>
                                        </>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              )}

                              <form style={{ display: 'flex', gap: 6, marginTop: 2 }} onSubmit={(e) => handleAddTopicTask(e, topic.id, subject.id)}>
                                <input
                                  type="text"
                                  required
                                  className="form-control"
                                  style={{ flex: 1, minWidth: 0, padding: '6px 9px', fontSize: '0.82rem' }}
                                  placeholder="+ Add task (e.g. pg 23–39)"
                                  value={formVal.title}
                                  onChange={(e) => setWorkTaskForms((p) => ({ ...p, [topic.id]: { ...formVal, title: e.target.value } }))}
                                />
                                <button
                                  type="submit"
                                  title="Add task"
                                  aria-label="Add task"
                                  className="btn-primary btn-sm"
                                  style={{ padding: '6px 10px', display: 'inline-flex', alignItems: 'center' }}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M12 5v14" />
                                    <path d="M5 12h14" />
                                  </svg>
                                </button>
                              </form>
                            </div>
                          )
                        })}

                        {addingTopicForSubject === subject.id ? (
                          <form
                            style={{
                              background: '#ffffff',
                              border: '1px solid #d4d4d8',
                              borderRadius: 12,
                              padding: '0.7rem',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.45rem',
                            }}
                            onSubmit={async (e) => {
                              await handleAddTopic(e)
                              setAddingTopicForSubject(null)
                            }}
                          >
                            <input
                              type="text"
                              required
                              autoFocus
                              className="form-control"
                              style={{ padding: '6px 9px', fontSize: '0.85rem' }}
                              placeholder="Topic / chapter name"
                              value={topicForm.name}
                              onChange={(e) => setTopicForm((p) => ({ ...p, subject_id: subject.id, name: e.target.value }))}
                            />
                            <input
                              type="text"
                              className="form-control"
                              style={{ padding: '6px 9px', fontSize: '0.8rem' }}
                              placeholder="Keywords for Bleep (optional)"
                              value={topicForm.keywords}
                              onChange={(e) => setTopicForm((p) => ({ ...p, subject_id: subject.id, keywords: e.target.value }))}
                            />
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <button type="submit" className="btn-primary btn-sm" style={{ flex: 1 }}>Plant seed</button>
                              <button
                                type="button"
                                aria-label="Cancel"
                                onClick={() => setAddingTopicForSubject(null)}
                                style={{ border: 'none', background: 'transparent', color: '#71717a', cursor: 'pointer', fontSize: '1.2rem', padding: '0 6px' }}
                              >
                                ×
                              </button>
                            </div>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setTopicForm({ subject_id: subject.id, name: '', keywords: '' })
                              setAddingTopicForSubject(subject.id)
                            }}
                            style={{
                              width: '100%',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 6,
                              padding: '0.55rem 0.75rem',
                              borderRadius: 10,
                              border: '1px dashed #d4d4d8',
                              background: 'transparent',
                              color: '#52525b',
                              fontSize: '0.84rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M12 5v14" />
                              <path d="M5 12h14" />
                            </svg>
                            Add topic
                          </button>
                        )}
                      </section>
                    ))}

                    <div style={{ flex: '0 0 280px' }}>
                      {addingSubjectOpen ? (
                        <form
                          style={{
                            background: '#f6f7f8',
                            border: '1px solid #d4d4d8',
                            borderRadius: 16,
                            padding: '0.85rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.5rem',
                          }}
                          onSubmit={async (e) => {
                            await handleAddSubject(e)
                            setAddingSubjectOpen(false)
                          }}
                        >
                          <input
                            type="text"
                            required
                            autoFocus
                            className="form-control"
                            style={{ padding: '7px 10px', fontSize: '0.88rem' }}
                            placeholder="Subject name (e.g. Biology)"
                            value={subjectForm.name}
                            onChange={(e) => setSubjectForm((p) => ({ ...p, name: e.target.value }))}
                          />
                          <input
                            type="date"
                            className="form-control"
                            style={{ padding: '6px 10px', fontSize: '0.82rem' }}
                            value={subjectForm.exam_date}
                            onChange={(e) => setSubjectForm((p) => ({ ...p, exam_date: e.target.value }))}
                          />
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <button type="submit" className="btn-primary btn-sm" style={{ flex: 1 }}>Add subject</button>
                            <button
                              type="button"
                              aria-label="Cancel"
                              onClick={() => setAddingSubjectOpen(false)}
                              style={{ border: 'none', background: 'transparent', color: '#71717a', cursor: 'pointer', fontSize: '1.2rem', padding: '0 6px' }}
                            >
                              ×
                            </button>
                          </div>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setSubjectForm({ name: '', exam_date: '' })
                            setAddingSubjectOpen(true)
                          }}
                          style={{
                            width: '100%',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 8,
                            padding: '0.85rem 1rem',
                            borderRadius: 16,
                            border: '1.5px dashed #d4d4d8',
                            background: 'rgba(246,247,248,0.6)',
                            color: '#3f3f46',
                            fontSize: '0.9rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M12 5v14" />
                            <path d="M5 12h14" />
                          </svg>
                          Add subject
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {view === 'ranking' && (() => {
                const entries = rankingData?.entries || []
                const top3 = entries.slice(0, 3)
                const rest = entries.slice(3)
                const podiumOrder = top3.length >= 2
                  ? [top3[1], top3[0], top3[2]].filter(Boolean)
                  : top3
                const initials = (name) => {
                  const clean = (name || '?').trim()
                  return clean.slice(0, 2).toUpperCase()
                }
                const medalColor = (rank) =>
                  rank === 1 ? '#e6a817' : rank === 2 ? '#9ca3af' : '#c07a45'
                const renderWreath = (color, size) => (
                  <svg
                    width={size}
                    height={size}
                    viewBox="0 0 120 120"
                    fill="none"
                    aria-hidden="true"
                    className="rk-wreath-svg"
                    style={{ color }}
                  >
                    <g fill="currentColor">
                      <path d="M51 98 C45 96, 40 99, 36 102 C42 103, 48 102, 51 98Z" />
                      <path d="M49 95 C43 90, 38 89, 33 90 C37 94, 43 96, 49 95Z" />
                      <path d="M40 91 C34 90, 29 92, 24 96 C30 97, 36 95, 40 91Z" />
                      <path d="M36 86 C31 80, 26 78, 21 78 C24 83, 30 86, 36 86Z" />
                      <path d="M29 81 C23 79, 18 81, 14 84 C19 86, 25 85, 29 81Z" />
                      <path d="M27 74 C23 68, 19 64, 15 62 C16 68, 21 73, 27 74Z" />
                      <path d="M23 66 C18 62, 13 61, 9 61 C12 66, 17 69, 23 66Z" />
                      <path d="M23 58 C21 51, 18 46, 15 43 C15 49, 18 55, 23 58Z" />
                      <path d="M22 49 C18 44, 15 41, 11 39 C13 45, 17 49, 22 49Z" />
                      <path d="M25 41 C25 34, 24 29, 22 25 C20 31, 21 37, 25 41Z" />
                      <path d="M27 34 C25 28, 24 23, 23 19 C20 25, 22 31, 27 34Z" />
                      <path d="M32 28 C34 22, 36 18, 39 14 C33 17, 30 22, 32 28Z" />
                      <path d="M31 24 C30 19, 30 15, 31 11 C27 16, 27 21, 31 24Z" />
                    </g>
                    <g fill="currentColor" transform="translate(120,0) scale(-1,1)">
                      <path d="M51 98 C45 96, 40 99, 36 102 C42 103, 48 102, 51 98Z" />
                      <path d="M49 95 C43 90, 38 89, 33 90 C37 94, 43 96, 49 95Z" />
                      <path d="M40 91 C34 90, 29 92, 24 96 C30 97, 36 95, 40 91Z" />
                      <path d="M36 86 C31 80, 26 78, 21 78 C24 83, 30 86, 36 86Z" />
                      <path d="M29 81 C23 79, 18 81, 14 84 C19 86, 25 85, 29 81Z" />
                      <path d="M27 74 C23 68, 19 64, 15 62 C16 68, 21 73, 27 74Z" />
                      <path d="M23 66 C18 62, 13 61, 9 61 C12 66, 17 69, 23 66Z" />
                      <path d="M23 58 C21 51, 18 46, 15 43 C15 49, 18 55, 23 58Z" />
                      <path d="M22 49 C18 44, 15 41, 11 39 C13 45, 17 49, 22 49Z" />
                      <path d="M25 41 C25 34, 24 29, 22 25 C20 31, 21 37, 25 41Z" />
                      <path d="M27 34 C25 28, 24 23, 23 19 C20 25, 22 31, 27 34Z" />
                      <path d="M32 28 C34 22, 36 18, 39 14 C33 17, 30 22, 32 28Z" />
                      <path d="M31 24 C30 19, 30 15, 31 11 C27 16, 27 21, 31 24Z" />
                    </g>
                    <path
                      d="M60 95 L61.8 100.2 L67 102 L61.8 103.8 L60 109 L58.2 103.8 L53 102 L58.2 100.2 Z"
                      fill="currentColor"
                    />
                  </svg>
                )
                return (
                  <div className="rk-wrap">
                    <div className="rk-sticky-top">
                      <div className="rk-top">
                        <h1 className="rk-title">Ranking</h1>
                        {rankingData?.current_user_rank && (
                          <span className="rk-you-pill tabular">
                            You #{rankingData.current_user_rank}
                          </span>
                        )}
                      </div>

                      <div className="rk-seg" role="tablist" aria-label="Ranking period">
                        {[
                          { id: 'daily', label: 'Daily' },
                          { id: 'weekly', label: 'Weekly' },
                          { id: 'all_time', label: 'All time' },
                        ].map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={rankingPeriod === tab.id}
                            className={`rk-seg-btn ${rankingPeriod === tab.id ? 'active' : ''}`}
                            onClick={() => {
                              setRankingPeriod(tab.id)
                              loadRanking(tab.id)
                            }}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>

                      {entries.length > 0 && (
                        <div className="rk-podium-fixed">
                          {podiumOrder.map((entry) => {
                            const isFirst = entry.rank === 1
                            const mc = medalColor(entry.rank)
                            return (
                              <div
                                key={entry.username}
                                className={`rk-podium-slot ${isFirst ? 'first' : ''} ${entry.is_current_user ? 'me' : ''}`}
                              >
                                <div className="rk-wreath-box">
                                  {renderWreath(mc, isFirst ? 86 : 74)}
                                  <span className="rk-wreath-avatar">
                                    {initials(entry.display_name || entry.username)}
                                  </span>
                                  <span className="rk-rank-chip" style={{ background: mc }}>
                                    {entry.rank}
                                  </span>
                                </div>
                                <div className="rk-podium-name">
                                  {entry.display_name}
                                  {entry.is_current_user ? ' · You' : ''}
                                </div>
                                <div className="rk-podium-min tabular">{entry.minutes} min</div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>

                    {rankingLoading && !entries.length ? (
                      <div className="rk-empty">Loading ranking…</div>
                    ) : rest.length > 0 ? (
                      <div className="rk-list-scroll">
                        {rest.map((entry) => {
                          const showHandle =
                            entry.username &&
                            entry.display_name?.toLowerCase() !== entry.username.toLowerCase()
                          return (
                            <div
                              key={entry.username}
                              className={`rk-row ${entry.is_current_user ? 'me' : ''}`}
                            >
                              <div className="rk-row-left">
                                <span className="rk-num tabular">{entry.rank}</span>
                                <span className="rk-row-avatar">
                                  {initials(entry.display_name || entry.username)}
                                </span>
                                <div style={{ minWidth: 0 }}>
                                  <div className="rk-name">
                                    {entry.display_name}
                                    {entry.is_current_user ? ' (You)' : ''}
                                  </div>
                                  {showHandle && (
                                    <div className="rk-handle">@{entry.username}</div>
                                  )}
                                </div>
                              </div>
                              <span className="rk-min tabular">{entry.minutes} min</span>
                            </div>
                          )
                        })}
                      </div>
                    ) : !entries.length ? (
                      <div className="rk-empty">No focus time logged yet.</div>
                    ) : null}
                  </div>
                )
              })()}

              {view === 'notifications' && (
                <div className="stack-md">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <button
                      type="button"
                      aria-label="Back"
                      onClick={() => navigate('today')}
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 999,
                        border: '1px solid #e4e4e7',
                        background: '#ffffff',
                        color: '#18181b',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M15 18l-6-6 6-6" />
                      </svg>
                    </button>
                    <h1 className="page-title" style={{ margin: 0, fontSize: '1.35rem' }}>Notifications</h1>
                  </div>

                  {(() => {
                    const nItems = []
                    const todayD = new Date()
                    todayD.setHours(0, 0, 0, 0)
                    ;(subjectsData?.subjects || []).forEach((s) => {
                      if (s.exam_date) {
                        const d = new Date(s.exam_date + 'T00:00:00')
                        const diff = Math.round((d - todayD) / 86400000)
                        if (diff >= 0 && diff <= 14) {
                          nItems.push({
                            id: `exam-${s.id}`,
                            title: `${s.name} exam ${diff === 0 ? 'today' : `in ${diff} day${diff === 1 ? '' : 's'}`}`,
                            meta: s.exam_date,
                            badge: 'Exam',
                            action: () => navigate('work'),
                          })
                        }
                      }
                      ;(s.topics || []).forEach((t) => {
                        const tasks = t.tasks || []
                        const done = t.done_tasks ?? tasks.filter((tk) => tk.done).length
                        const total = t.total_tasks ?? tasks.length
                        if (total > 0 && done === total) {
                          nItems.push({
                            id: `tree-${t.id}`,
                            title: `${t.name} reached 100%!`,
                            meta: `${s.name} · Full tree grown`,
                            badge: 'Grown',
                            action: () => navigate('garden'),
                          })
                        } else if (total > done) {
                          const nextTask = tasks.find((tk) => !tk.done)
                          nItems.push({
                            id: `pending-${t.id}`,
                            title: `${total - done} task${total - done === 1 ? '' : 's'} left in ${t.name}`,
                            meta: nextTask ? `Next: ${nextTask.title}` : s.name,
                            badge: 'Pending',
                            action: () => (nextTask ? openTeachForTopic(t.id, nextTask.id) : navigate('teach')),
                          })
                        }
                      })
                    })
                    if (nItems.length === 0) {
                      return (
                        <section className="panel" style={{ textAlign: 'center', padding: '2rem 1rem' }}>
                          <p className="record-meta" style={{ margin: 0 }}>All caught up! No notifications right now.</p>
                        </section>
                      )
                    }
                    return (
                      <div className="panel" style={{ padding: 0, overflow: 'hidden' }}>
                        {nItems.map((it, idx) => (
                          <button
                            key={it.id}
                            type="button"
                            onClick={it.action}
                            style={{
                              width: '100%',
                              textAlign: 'left',
                              border: 'none',
                              borderBottom: idx === nItems.length - 1 ? 'none' : '1px solid #f4f4f5',
                              background: '#ffffff',
                              padding: '0.9rem 1rem',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '0.75rem',
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#18181b' }}>{it.title}</div>
                              <div style={{ fontSize: '0.78rem', color: '#71717a', marginTop: 2 }}>{it.meta}</div>
                            </div>
                            <span className="status-badge info" style={{ flexShrink: 0 }}>{it.badge}</span>
                          </button>
                        ))}
                      </div>
                    )
                  })()}
                </div>
              )}

              {view === 'settings' && (
                <div
                  style={{
                    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", Arial, sans-serif',
                    maxWidth: 640,
                    margin: '0 auto',
                    padding: '0.25rem 0 2rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '1rem',
                  }}
                >
                  {(() => {
                    const q = settingsQuery.trim().toLowerCase()
                    const sections = [
                      {
                        id: 'account',
                        group: 'Your account',
                        title: 'Personal details',
                        keywords: 'profile display name email bio study track daily goal account',
                        icon: (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
                          </svg>
                        ),
                      },
                      {
                        id: 'focus',
                        group: 'How you use Sproutly',
                        title: 'Focus & study timer',
                        keywords: 'focus break minutes timer compact dashboard auto pause',
                        icon: (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
                          </svg>
                        ),
                      },
                      {
                        id: 'notifications',
                        group: 'How you use Sproutly',
                        title: 'Notifications',
                        keywords: 'notifications email alerts reminders study updates',
                        icon: (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" />
                          </svg>
                        ),
                      },
                      {
                        id: 'privacy',
                        group: 'Your data & privacy',
                        title: 'Privacy, cookies & export',
                        keywords: 'privacy cookies consent export download json data tour guide',
                        icon: (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="11" width="18" height="10" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
                          </svg>
                        ),
                      },
                      {
                        id: 'about',
                        group: 'More info & support',
                        title: 'About & legal',
                        keywords: 'privacy policy terms cookies legal about support',
                        icon: (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="9" /><path d="M12 16v-4M12 8h.01" />
                          </svg>
                        ),
                      },
                      {
                        id: 'danger',
                        group: 'Login',
                        title: 'Sign out & delete account',
                        keywords: 'sign out logout delete account remove password danger',
                        danger: true,
                        icon: (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" />
                          </svg>
                        ),
                      },
                    ]

                    if (settingsSection) {
                      const active = sections.find((s) => s.id === settingsSection)
                      return (
                        <>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.25rem' }}>
                            <button
                              type="button"
                              aria-label="Back to Settings"
                              onClick={() => setSettingsSection(null)}
                              style={{
                                width: 34,
                                height: 34,
                                borderRadius: 999,
                                border: 'none',
                                background: '#f5f6f7',
                                color: '#18181b',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                              }}
                            >
                              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M15 18l-6-6 6-6" />
                              </svg>
                            </button>
                            <h1 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 700, letterSpacing: '-0.02em', color: '#18181b' }}>
                              {active?.title || 'Settings'}
                            </h1>
                          </div>

                          {settingsSection === 'account' && (
                            <form className="form-stack ig-subform" onSubmit={handleSaveProfile}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', marginBottom: '0.25rem' }}>
                                <div style={{ width: 56, height: 56, borderRadius: 999, background: '#f2f3f5', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: '#097739', fontWeight: 700, fontSize: '1.1rem' }}>
                                  {(profileForm.avatar_url || user?.profile?.avatar_url) ? (
                                    <img src={profileForm.avatar_url || user?.profile?.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                  ) : getInitials(user)}
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                  <label htmlFor="ig-avatar-file" style={{ color: '#097739', fontSize: '0.88rem', fontWeight: 600, cursor: 'pointer', margin: 0 }}>
                                    Change profile photo
                                  </label>
                                  <input
                                    id="ig-avatar-file"
                                    type="file"
                                    accept="image/*"
                                    style={{ display: 'none' }}
                                    onChange={async (e) => {
                                      const file = e.target.files?.[0]
                                      if (!file) return
                                      try {
                                        const dataUrl = await resizeAvatarFile(file)
                                        setProfileForm((p) => ({ ...p, avatar_url: dataUrl }))
                                      } catch {}
                                    }}
                                  />
                                  {(profileForm.avatar_url || user?.profile?.avatar_url) && (
                                    <button type="button" onClick={() => setProfileForm((p) => ({ ...p, avatar_url: '' }))} style={{ border: 'none', background: 'transparent', color: '#71717a', fontSize: '0.78rem', padding: 0, textAlign: 'left', cursor: 'pointer' }}>
                                      Remove photo
                                    </button>
                                  )}
                                </div>
                              </div>
                              <div className="field">
                                <label htmlFor="ig-gender">Gender (optional)</label>
                                <select id="ig-gender" className="form-control" value={profileForm.gender || ''} onChange={(e) => setProfileForm((p) => ({ ...p, gender: e.target.value }))}>
                                  <option value="">Prefer not to say</option>
                                  <option value="Female">Female</option>
                                  <option value="Male">Male</option>
                                  <option value="Non-binary">Non-binary</option>
                                  <option value="Other">Other</option>
                                </select>
                              </div>
                              <div className="field">
                                <label htmlFor="ig-name">Display name</label>
                                <input id="ig-name" type="text" className="form-control" value={profileForm.display_name} onChange={(e) => setProfileForm((p) => ({ ...p, display_name: e.target.value }))} />
                              </div>
                              <div className="field">
                                <label htmlFor="ig-track">Study track</label>
                                <input id="ig-track" type="text" className="form-control" value={profileForm.study_track} onChange={(e) => setProfileForm((p) => ({ ...p, study_track: e.target.value }))} />
                              </div>
                              <div className="field">
                                <label htmlFor="ig-goal">Daily study goal (min)</label>
                                <input id="ig-goal" type="number" className="form-control" value={profileForm.daily_study_goal_minutes} onChange={(e) => setProfileForm((p) => ({ ...p, daily_study_goal_minutes: e.target.value }))} />
                              </div>
                              <div className="field">
                                <label htmlFor="ig-email">Email</label>
                                <input id="ig-email" type="email" className="form-control" value={profileForm.email} onChange={(e) => setProfileForm((p) => ({ ...p, email: e.target.value }))} />
                              </div>
                              <div className="field">
                                <label htmlFor="ig-bio">Bio</label>
                                <textarea id="ig-bio" rows={2} className="form-control" value={profileForm.bio} onChange={(e) => setProfileForm((p) => ({ ...p, bio: e.target.value }))} />
                              </div>
                              <button type="submit" className="btn-primary">Save profile</button>
                            </form>
                          )}

                          {settingsSection === 'focus' && (
                            <form className="form-stack ig-subform" onSubmit={handleSaveSettings}>
                              <div className="field">
                                <label htmlFor="ig-focus">Default focus minutes</label>
                                <input id="ig-focus" type="number" className="form-control" value={settingsForm.focus_minutes_default} onChange={(e) => setSettingsForm((p) => ({ ...p, focus_minutes_default: e.target.value }))} />
                              </div>
                              <div className="field">
                                <label htmlFor="ig-break">Default break minutes</label>
                                <input id="ig-break" type="number" className="form-control" value={settingsForm.break_minutes_default} onChange={(e) => setSettingsForm((p) => ({ ...p, break_minutes_default: e.target.value }))} />
                              </div>
                              <label className="checkbox-row" style={{ padding: '0.35rem 0' }}>
                                <input type="checkbox" checked={settingsForm.compact_dashboard} onChange={(e) => setSettingsForm((p) => ({ ...p, compact_dashboard: e.target.checked }))} />
                                <span>Compact dashboard</span>
                              </label>
                              <button type="submit" className="btn-primary">Save focus settings</button>
                            </form>
                          )}

                          {settingsSection === 'notifications' && (
                            <form className="form-stack ig-subform" onSubmit={handleSaveSettings}>
                              <label className="checkbox-row" style={{ padding: '0.35rem 0' }}>
                                <input type="checkbox" checked={settingsForm.email_notifications_enabled} onChange={(e) => setSettingsForm((p) => ({ ...p, email_notifications_enabled: e.target.checked }))} />
                                <span>Email notifications</span>
                              </label>
                              <button type="submit" className="btn-primary">Save notification settings</button>
                              <button type="button" className="btn-secondary" onClick={() => navigate('notifications')}>View notifications</button>
                            </form>
                          )}

                          {settingsSection === 'privacy' && (
                            <div className="ig-sublist">
                              <button type="button" className="avatar-menu-item" style={{ borderRadius: 12, padding: '0.85rem 0.9rem' }} onClick={() => setShowCookieModal(true)}>
                                <span>Cookie preferences</span>
                              </button>
                              <a href="/api/export/" className="avatar-menu-item" style={{ borderRadius: 12, padding: '0.85rem 0.9rem', textDecoration: 'none' }}>
                                <span>Export study data (JSON)</span>
                              </a>
                              <button type="button" className="avatar-menu-item" style={{ borderRadius: 12, padding: '0.85rem 0.9rem' }} onClick={() => { setTutorialStep(0); setShowTutorial(true) }}>
                                <span>Replay guided tour</span>
                              </button>
                            </div>
                          )}

                          {settingsSection === 'about' && (
                            <div className="ig-sublist">
                              <a href="/privacy/" className="avatar-menu-item" style={{ borderRadius: 12, padding: '0.85rem 0.9rem', textDecoration: 'none' }}><span>Privacy policy</span></a>
                              <a href="/terms/" className="avatar-menu-item" style={{ borderRadius: 12, padding: '0.85rem 0.9rem', textDecoration: 'none' }}><span>Terms of use</span></a>
                              <a href="/cookies/" className="avatar-menu-item" style={{ borderRadius: 12, padding: '0.85rem 0.9rem', textDecoration: 'none' }}><span>Cookie policy</span></a>
                            </div>
                          )}

                          {settingsSection === 'danger' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                              <button type="button" className="btn-secondary" style={{ width: '100%' }} onClick={handleLogout}>
                                Sign out
                              </button>
                              <form className="form-stack" style={{ background: '#fef2f2', borderRadius: 18, padding: '1rem' }} onSubmit={handleDeleteAccount}>
                                <strong style={{ color: '#b42318', fontSize: '0.92rem' }}>Delete account</strong>
                                <input type="text" className="form-control" placeholder="Type DELETE to confirm" value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} />
                                <input type="password" className="form-control" placeholder="Password (if set)" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} />
                                <button type="submit" className="btn-secondary" style={{ color: '#b42318', borderColor: '#fecaca' }}>
                                  Permanently delete account
                                </button>
                              </form>
                            </div>
                          )}
                        </>
                      )
                    }

                    const filtered = sections.filter(
                      (s) => !q || s.title.toLowerCase().includes(q) || s.group.toLowerCase().includes(q) || s.keywords.includes(q)
                    )
                    const groups = []
                    filtered.forEach((item) => {
                      let g = groups.find((x) => x.name === item.group)
                      if (!g) {
                        g = { name: item.group, items: [] }
                        groups.push(g)
                      }
                      g.items.push(item)
                    })

                    return (
                      <>
                        <h1 style={{ margin: '0 0 0.1rem', fontSize: '1.55rem', fontWeight: 700, letterSpacing: '-0.025em', color: '#18181b' }}>
                          Settings
                        </h1>

                        <div style={{ position: 'relative' }}>
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8e8e93" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
                            <circle cx="11" cy="11" r="7" /><path d="M21 21l-4.35-4.35" />
                          </svg>
                          <input
                            type="search"
                            placeholder="Search"
                            value={settingsQuery}
                            onChange={(e) => setSettingsQuery(e.target.value)}
                            style={{
                              width: '100%',
                              boxSizing: 'border-box',
                              border: 'none',
                              borderRadius: 12,
                              background: '#efefef',
                              padding: '0.62rem 0.9rem 0.62rem 2.35rem',
                              fontSize: '0.95rem',
                              color: '#18181b',
                              outline: 'none',
                            }}
                          />
                        </div>

                        {groups.length > 0 ? (
                          groups.map((g) => (
                            <div key={g.name} style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', marginTop: '0.25rem' }}>
                              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#737373', padding: '0 0.35rem 0.15rem' }}>
                                {g.name}
                              </div>
                              {g.items.map((it) => (
                                <button
                                  key={it.id}
                                  type="button"
                                  onClick={() => setSettingsSection(it.id)}
                                  style={{
                                    width: '100%',
                                    border: 'none',
                                    background: 'transparent',
                                    borderRadius: 12,
                                    padding: '0.72rem 0.55rem',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '0.75rem',
                                    cursor: 'pointer',
                                    color: it.danger ? '#b42318' : '#18181b',
                                    textAlign: 'left',
                                  }}
                                >
                                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', fontSize: '0.96rem', fontWeight: 500 }}>
                                    {it.icon}
                                    <span>{it.title}</span>
                                  </span>
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#a1a1aa" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M9 18l6-6-6-6" />
                                  </svg>
                                </button>
                              ))}
                            </div>
                          ))
                        ) : (
                          <p style={{ color: '#737373', fontSize: '0.9rem', textAlign: 'center', padding: '1.5rem 0' }}>
                            No matching settings found.
                          </p>
                        )}
                      </>
                    )
                  })()}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {user && (
        <nav className="mobile-navigation" aria-label="Mobile navigation">
          <ul className="mobile-nav-list">
            {primaryNavItems.filter((item) => item.id !== 'ranking').map((item) => (
              <li key={item.id}>
                <a
                  href={item.path}
                  className="mobile-nav-anchor"
                  aria-current={view === item.id ? 'page' : undefined}
                  onClick={(e) => handleNavClick(e, item.id)}
                >
                  <MobileNavIcon id={item.id} />
                  <span>{item.id === 'work' ? 'Work' : item.label}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {!user && (
      <footer className="site-footer">
        <div className="content-container">
          <div className="footer-grid">
            <div>
              <a href="/" className="brand-link" onClick={(e) => handleNavClick(e, 'today')}>
                <span className="brand-mark">
                  <BrandLogo />
                </span>
                <span>Sproutly</span>
              </a>
              <p className="footer-brand-copy">
                Calm study planning paired with a living isometric garden powered by spaced recall.
              </p>
            </div>

            <nav aria-label="Study navigation">
              <h2 className="footer-heading">Study</h2>
              <ul className="footer-links">
                <li><a href="/" onClick={(e) => handleNavClick(e, 'today')}>Today</a></li>
                <li><a href="/garden" onClick={(e) => handleNavClick(e, 'garden')}>Garden</a></li>
                <li><a href="/focus" onClick={(e) => handleNavClick(e, 'focus')}>Focus timer</a></li>
                <li><a href="/teach" onClick={(e) => handleNavClick(e, 'teach')}>Teach Bleep</a></li>
              </ul>
            </nav>

            <nav aria-label="Workspace navigation">
              <h2 className="footer-heading">Workspace</h2>
              <ul className="footer-links">
                <li><a href="/progress" onClick={(e) => handleNavClick(e, 'progress')}>Progress</a></li>
                <li><a href="/subjects" onClick={(e) => handleNavClick(e, 'subjects')}>Subjects</a></li>
                <li><a href="/work" onClick={(e) => handleNavClick(e, 'work')}>My work</a></li>
                <li><a href="/ranking" onClick={(e) => handleNavClick(e, 'ranking')}>Ranking</a></li>
                <li><a href="/settings" onClick={(e) => handleNavClick(e, 'settings')}>Settings</a></li>
              </ul>
            </nav>

            <div>
              <h2 className="footer-heading">Simulation</h2>
              <p className="footer-sim-copy">
                Preview how plants react as days pass without review.
              </p>
              {user && (
                <button type="button" className="btn-dark-ghost btn-sm" onClick={handleNextDay}>
                  Simulate +1 day
                </button>
              )}
            </div>
          </div>

          <div className="footer-bottom">
            <div className="footer-legal-group">
              <span>© {new Date().getFullYear()} Sproutly</span>
              <a href="/privacy/" className="footer-legal-link" target="_blank" rel="noopener noreferrer">Privacy</a>
              <a href="/terms/" className="footer-legal-link" target="_blank" rel="noopener noreferrer">Terms</a>
              <a href="/cookies/" className="footer-legal-link" target="_blank" rel="noopener noreferrer">Cookies</a>
              <button type="button" className="footer-legal-btn" onClick={openCookieSettings}>
                Cookie settings
              </button>
              {user && (
                <button type="button" className="footer-legal-btn" onClick={openTutorial}>
                  Tour
                </button>
              )}
            </div>
            <span>
              Made by{' '}
              <a
                href="https://www.instagram.com/riddo.nt/"
                target="_blank"
                rel="noopener noreferrer"
                className="footer-credit-link"
              >
                Riddo
              </a>
              {' '}and{' '}
              <a
                href="https://www.instagram.com/aidnth14/"
                target="_blank"
                rel="noopener noreferrer"
                className="footer-credit-link"
              >
                Shoroz
              </a>
            </span>
          </div>
        </div>
      </footer>
      )}

      {!cookieConsent && !showCookieModal && (
        <aside className="cookie-banner" role="dialog" aria-live="polite" aria-label="Cookie preferences">
          <div className="cookie-banner-copy">
            <strong>Cookies &amp; privacy</strong>
            <p>
              We use essential cookies to keep you signed in and protect your account. Optional preferences stay local.{' '}
              <a href="/cookies/" target="_blank" rel="noopener noreferrer">Learn more</a>
            </p>
          </div>
          <div className="cookie-banner-actions">
            <button type="button" className="btn-secondary btn-sm" onClick={openCookieSettings}>
              Customize
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => saveCookieConsent({ preferences: false, analytics: false })}
            >
              Essential only
            </button>
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => saveCookieConsent({ preferences: true, analytics: true })}
            >
              Accept all
            </button>
          </div>
        </aside>
      )}

      {showCookieModal && (
        <div
          className="cookie-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cookie-modal-title"
          onClick={() => setShowCookieModal(false)}
        >
          <div className="cookie-modal" onClick={(e) => e.stopPropagation()}>
            <div className="spread-row" style={{ marginBottom: '0.6rem' }}>
              <h2 id="cookie-modal-title" className="section-heading" style={{ margin: 0 }}>Cookie settings</h2>
              <button type="button" className="btn-secondary btn-sm" onClick={() => setShowCookieModal(false)}>
                Close
              </button>
            </div>
            <p className="record-meta" style={{ marginBottom: '1rem' }}>
              Choose how Sproutly uses cookies and browser storage. Read our{' '}
              <a href="/privacy/" target="_blank" rel="noopener noreferrer" className="inline-link">Privacy Policy</a>
              {' '}and{' '}
              <a href="/cookies/" target="_blank" rel="noopener noreferrer" className="inline-link">Cookie Policy</a>.
            </p>

            <div className="cookie-pref-list">
              <div className="cookie-pref-row">
                <div>
                  <strong>Essential cookies</strong>
                  <p className="record-meta">Login sessions and CSRF protection. Required for the app to work.</p>
                </div>
                <span className="status-badge info">Always on</span>
              </div>

              <label className="cookie-pref-row cookie-pref-toggle">
                <div>
                  <strong>Preferences</strong>
                  <p className="record-meta">Remembers local UI settings and your saved consent choice.</p>
                </div>
                <input
                  type="checkbox"
                  checked={cookieDraft.preferences}
                  onChange={(e) => setCookieDraft((p) => ({ ...p, preferences: e.target.checked }))}
                />
              </label>

              <label className="cookie-pref-row cookie-pref-toggle">
                <div>
                  <strong>Analytics (opt-in)</strong>
                  <p className="record-meta">Helps improve Sproutly. No ad trackers or data resale.</p>
                </div>
                <input
                  type="checkbox"
                  checked={cookieDraft.analytics}
                  onChange={(e) => setCookieDraft((p) => ({ ...p, analytics: e.target.checked }))}
                />
              </label>
            </div>

            <div className="cookie-modal-actions">
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => saveCookieConsent({ preferences: false, analytics: false })}
              >
                Essential only
              </button>
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => saveCookieConsent(cookieDraft)}
              >
                Save preferences
              </button>
            </div>
          </div>
        </div>
      )}
      {showReviewPrompt && user && !showTutorial && (
        <div className="review-prompt-card" role="dialog" aria-label="Share a review">
          <div className="review-prompt-head">
            <div>
              <strong>Enjoying Sproutly?</strong>
              <p>Leave a quick review for our welcome page.</p>
            </div>
            <button
              type="button"
              className="review-prompt-close"
              onClick={snoozeReviewPrompt}
              aria-label="Maybe later"
            >
              ×
            </button>
          </div>
          <form onSubmit={submitInAppReview}>
            <div className="review-prompt-stars">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`review-star-btn ${n <= reviewRating ? 'active' : ''}`}
                  onClick={() => setReviewRating(n)}
                  aria-label={`${n} stars`}
                >
                  ★
                </button>
              ))}
            </div>
            <textarea
              className="review-prompt-input"
              rows={3}
              maxLength={600}
              placeholder="What do you like most about your study garden?"
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
            />
            {reviewError && <div className="review-prompt-error">{reviewError}</div>}
            <div className="review-prompt-actions">
              <button type="button" className="btn-ghost btn-sm" onClick={snoozeReviewPrompt}>
                Maybe later
              </button>
              <button type="submit" className="btn-primary btn-sm" disabled={reviewSaving}>
                {reviewSaving ? 'Posting…' : 'Post review'}
              </button>
            </div>
          </form>
        </div>
      )}
      {user && (
        <button className="guide-fab"
          type="button"
          onClick={() => {
            setTutorialStep(0)
            setShowTutorial(true)
          }}
          aria-label="Open page guide"
          title="Page guide"
          style={{
            position: 'fixed',
            right: 20, bottom: 18,
            zIndex: 75,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '8px 12px',
            borderRadius: 999,
            border: '1px solid rgba(15,23,42,0.10)',
            background: 'rgba(255,255,255,0.92)',
            color: '#334155',
            boxShadow: '0 6px 18px rgba(15,23,42,0.08)',
            backdropFilter: 'blur(8px)',
            fontSize: 12.5,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <span aria-hidden="true">?</span>
          <span>Guide</span>
        </button>
      )}
      {showTutorial && user && (
        <GuidedCursorTour
          steps={view === 'today' ? TUTORIAL_STEPS : (PAGE_TOURS[view] || TUTORIAL_STEPS)}
          stepIndex={Math.min(
            tutorialStep,
            (view === 'today' ? TUTORIAL_STEPS : (PAGE_TOURS[view] || TUTORIAL_STEPS)).length - 1,
          )}
          onBack={() => setTutorialStep((s) => Math.max(0, s - 1))}
          onNext={() => {
            const list = view === 'today' ? TUTORIAL_STEPS : (PAGE_TOURS[view] || TUTORIAL_STEPS)
            setTutorialStep((s) => Math.min(list.length - 1, s + 1))
          }}
          onClose={dismissTutorial}
        />
      )}
      {view !== 'teach' && (
      <BleepAssistant
        user={user}
        view={view}
        dashboard={dashboard}
        tasks={tasks}
        onNavigate={(target) => navigate(target)}
        onTeachTopic={(topicId) => openTeachForTopic(topicId)}
                    onFocusTopic={(topicId) => { setFocusTopicId(String(topicId)); navigate('focus') }}
      />
      )}
      <PhotoCropperModal
        file={cropState?.file || null}
        onCancel={() => setCropState(null)}
        onCrop={(dataUrl) => {
          const cb = cropState?.onDone
          setCropState(null)
          if (cb) cb(dataUrl)
        }}
      />
    </div>
  )
}