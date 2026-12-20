import { useEffect, useMemo, useRef, useState } from 'react'

const NOTIF_LOG_KEY = 'sproutly_notif_sent_v1'

const PROMPT_CARDS = [
  { label: 'Where am I behind\nright now?', prompt: 'Where am I behind?', icon: '✦', color: '#2563eb' },
  { label: 'Check my garden\nhealth & stats', prompt: 'Check my progress', icon: '◈', color: '#16a34a' },
  { label: 'Open my study\nwork board', prompt: 'Open my work', icon: '▤', color: '#0f172a' },
  { label: 'Turn on real-time\nnotifications', prompt: 'Enable notifications', icon: '●', color: '#7c3aed' },
]

function getSwRegistration() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null
  return navigator.serviceWorker.getRegistration('/sw.js')
}

async function sendRealtimeNotification({ title, body, url = '/today', tag = 'sproutly-live' }) {
  if (typeof window === 'undefined' || !('Notification' in window)) return false
  if (Notification.permission !== 'granted') return false
  try {
    const reg = await getSwRegistration()
    if (reg && 'showNotification' in reg) {
      await reg.showNotification(title, { body, tag, renotify: true, data: { url } })
      return true
    }
    const n = new Notification(title, { body, tag })
    n.onclick = () => {
      window.focus()
      window.location.href = url
    }
    return true
  } catch {
    return false
  }
}

export default function BleepAssistant({
  user,
  view,
  dashboard,
  tasks = [],
  onNavigate,
  onTeachTopic,
}) {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [notifPerm, setNotifPerm] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  )
    const chatStorageKey = `sproutly_bleep_chat_v1:${user?.id || 'guest'}`
  const [messages, setMessages] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(chatStorageKey) || '[]')
      if (Array.isArray(saved) && saved.length > 0) return saved
    } catch {}
    return []
  })
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(chatStorageKey) || '[]')
      setMessages(Array.isArray(saved) ? saved : [])
    } catch {
      setMessages([])
    }
  }, [chatStorageKey])
  useEffect(() => {
    try {
      localStorage.setItem(chatStorageKey, JSON.stringify(messages.slice(-80)))
    } catch {}
  }, [chatStorageKey, messages])
  const bottomRef = useRef(null)

  const summary = useMemo(() => {
    const healthPct = Math.round((dashboard?.garden?.health ?? 0) * 100)
    const dueTopics = dashboard?.today_items || []
    const focusMin = dashboard?.week_minutes ?? dashboard?.focus_minutes_week ?? dashboard?.focus_week ?? 0
    const overdueTasks = tasks.filter((t) => !t.done && t.overdue)
    const openTasks = tasks.filter((t) => !t.done)
    const doneTasks = tasks.filter((t) => t.done)
    return { healthPct, dueTopics, focusMin, overdueTasks, openTasks, doneTasks }
  }, [dashboard, tasks])

  useEffect(() => {
    if (!user || typeof window === 'undefined' || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  }, [user])

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, open])

  useEffect(() => {
    if (!user || notifPerm !== 'granted' || !dashboard) return
    let sent = {}
    try {
      sent = JSON.parse(localStorage.getItem(NOTIF_LOG_KEY) || '{}')
    } catch {
      sent = {}
    }
    const now = Date.now()
    const COOLDOWN = 6 * 60 * 60 * 1000

    if (summary.overdueTasks.length > 0 && (!sent.overdue || now - sent.overdue > COOLDOWN)) {
      sent.overdue = now
      localStorage.setItem(NOTIF_LOG_KEY, JSON.stringify(sent))
      sendRealtimeNotification({
        title: `${summary.overdueTasks.length} overdue task${summary.overdueTasks.length === 1 ? '' : 's'}`,
        body: 'Weeds are sprouting in your garden. Open My work to clear them.',
        url: '/work',
        tag: 'sproutly-overdue',
      })
    } else if (summary.dueTopics.length > 0 && (!sent.due || now - sent.due > COOLDOWN)) {
      sent.due = now
      localStorage.setItem(NOTIF_LOG_KEY, JSON.stringify(sent))
      const top = summary.dueTopics[0]
      sendRealtimeNotification({
        title: `Time to review ${top.title}`,
        body: `${summary.dueTopics.length} topic${summary.dueTopics.length === 1 ? '' : 's'} queued · Garden health ${summary.healthPct}%`,
        url: '/today',
        tag: 'sproutly-due',
      })
    }
  }, [user, notifPerm, dashboard, summary])

  async function requestNotifications() {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'Your browser does not support desktop notifications.'
    }
    if (navigator.serviceWorker) {
      try {
        await navigator.serviceWorker.register('/sw.js')
      } catch {
        return 'Notifications require localhost or HTTPS.'
      }
    }
    const perm = await Notification.requestPermission()
    setNotifPerm(perm)
    if (perm === 'granted') {
      await sendRealtimeNotification({
        title: 'Sproutly notifications enabled',
        body: 'I will alert you when tasks go overdue or topics need review.',
        url: '/today',
        tag: 'sproutly-welcome',
      })
      return 'Push notifications are live! I just sent a test alert.'
    }
    if (perm === 'denied') {
      return 'Notifications are blocked in browser settings for localhost.'
    }
    return 'Notification prompt was dismissed.'
  }

  function buildReply(raw) {
    const q = raw.toLowerCase().trim()

    if (/notif|alert|remind|push/.test(q)) {
      if (notifPerm === 'granted') {
        sendRealtimeNotification({
          title: 'Sproutly live check-in',
          body: `Garden health ${summary.healthPct}% · ${summary.dueTopics.length} queued · ${summary.overdueTasks.length} overdue.`,
          url: '/work',
          tag: 'sproutly-test',
        })
        return {
          text: `Sent a live alert! Right now you have ${summary.dueTopics.length} topic(s) due and ${summary.overdueTasks.length} overdue task(s).`,
          actions: [{ label: 'Open My work', view: 'work' }],
        }
      }
      return {
        text: 'Enable real-time browser notifications to get instant alerts when tasks go overdue or topics fade.',
        actions: [{ label: 'Enable notifications', trigger: 'enable-notif' }],
      }
    }

    if (/behind|due|queue|weak|forget|fresh|next|teach|what should/.test(q)) {
      if (!summary.dueTopics.length && !summary.overdueTasks.length) {
        return {
          text: `All caught up! Garden health is ${summary.healthPct}% with zero overdue tasks.`,
          actions: [{ label: 'Open Garden', view: 'garden' }],
        }
      }
      const lines = summary.dueTopics
        .slice(0, 4)
        .map((it) => `• ${it.title} — ${it.reason}`)
        .join('\n')
      return {
        text:
          `Needs attention (${summary.healthPct}% health):\n` +
          (lines || 'No topics queued.') +
          (summary.overdueTasks.length ? `\n• ${summary.overdueTasks.length} overdue task(s)` : ''),
        actions: [
          ...summary.dueTopics
            .filter((it) => it.topic_id)
            .slice(0, 2)
            .map((it) => ({ label: `Teach ${it.title}`, topicId: it.topic_id })),
          { label: 'My work', view: 'work' },
        ],
      }
    }

    if (/progress|health|stat|summary|score|how am i|track/.test(q)) {
      return {
        text:
          `Right now (/${view}):\n` +
          `• Garden health: ${summary.healthPct}%\n` +
          `• Focus this week: ${summary.focusMin} min\n` +
          `• Tasks done: ${summary.doneTasks.length}/${tasks.length}\n` +
          `• Queued topics: ${summary.dueTopics.length}`,
        actions: [
          { label: 'Progress', view: 'progress' },
          { label: 'Garden', view: 'garden' },
          { label: 'My work', view: 'work' },
        ],
      }
    }

    if (/\bgarden\b|plant|tree|timelapse/.test(q)) {
      onNavigate?.('garden')
      return {
        text: 'Opened your living Garden. Click any plant to review or tap Timelapse to watch it grow.',
        actions: [{ label: 'Today', view: 'today' }],
      }
    }

    if (/\bwork\b|task|board|chapter|homework|overdue|weed/.test(q)) {
      onNavigate?.('work')
      return {
        text: `Opened My work board. ${summary.dueTopics.length} topic(s) due for review and ${summary.openTasks.length} open task(s).`,
        actions: [{ label: 'Garden', view: 'garden' }],
      }
    }

    if (/\bfocus\b|timer|pomodoro|study/.test(q)) {
      onNavigate?.('focus')
      return { text: 'Opened Focus timer. Start a session to grow your topics.' }
    }

    if (/\bsubject|topic|edit|delete|add/.test(q)) {
      onNavigate?.('subjects')
      return { text: 'Opened Subjects to add, edit, or delete subjects and topics.' }
    }

    if (/\bsetting|profile|account|theme/.test(q)) {
      onNavigate?.('settings')
      return { text: 'Opened Settings.' }
    }

    if (/\btoday\b|home|dashboard/.test(q)) {
      onNavigate?.('today')
      return { text: 'Back on your Today dashboard.' }
    }

    return {
      text: "I can navigate any page, check what's overdue, summarize your garden progress, or enable real-time alerts.",
      actions: [
        { label: 'Where am I behind?', prompt: 'Where am I behind?' },
        { label: 'Check progress', prompt: 'Check my progress' },
      ],
    }
  }

  async function handleAction(act) {
    if (act.view) return onNavigate?.(act.view)
    if (act.topicId) return onTeachTopic?.(act.topicId)
    if (act.trigger === 'enable-notif') {
      const msg = await requestNotifications()
      setMessages((m) => [...m, { role: 'assistant', text: msg }])
      return
    }
    if (act.prompt) handleSend(act.prompt)
  }

  function handleSend(textOverride) {
    const clean = (textOverride ?? input).trim()
    if (!clean) return
    const reply = buildReply(clean)
    setMessages((m) => [...m, { role: 'user', text: clean }, { role: 'assistant', ...reply }])
    if (!textOverride) setInput('')
  }

  if (!user) return null

  const badgeCount = summary.overdueTasks.length + (summary.dueTopics.length > 0 ? 1 : 0)
  const isEmpty = messages.length === 0

  return (
    <>
      <style>{`
        @keyframes bleepMorph {
          0%   { border-radius: 56% 44% 52% 48% / 48% 58% 42% 52%; }
          22%  { border-radius: 44% 56% 46% 54% / 55% 44% 56% 45%; }
          45%  { border-radius: 52% 48% 58% 42% / 44% 54% 46% 56%; }
          68%  { border-radius: 46% 54% 44% 56% / 56% 46% 54% 44%; }
          100% { border-radius: 56% 44% 52% 48% / 48% 58% 42% 52%; }
        }
        @keyframes bleepTwitch {
          0%, 100% { transform: scale(1) translate3d(0, 0, 0) rotate(0deg); }
          14%      { transform: scale(1.07, 0.96) translate3d(1px, -1px, 0) rotate(4deg); }
          29%      { transform: scale(0.97, 1.06) translate3d(-1px, 1px, 0) rotate(-3deg); }
          48%      { transform: scale(1.08) translate3d(0, -2px, 0) rotate(6deg); }
          63%      { transform: scale(0.99, 1.03) translate3d(1.5px, 0.5px, 0) rotate(-4deg); }
          82%      { transform: scale(1.05, 0.97) translate3d(-1px, -1px, 0) rotate(3deg); }
        }
        @keyframes bleepSwirlA {
          0%   { transform: rotate(0deg) scale(1.18); }
          100% { transform: rotate(360deg) scale(1.18); }
        }
        @keyframes bleepSwirlB {
          0%   { transform: rotate(360deg) scale(1.24) translate(4%, -3%); }
          50%  { transform: rotate(180deg) scale(1.15) translate(-4%, 4%); }
          100% { transform: rotate(0deg) scale(1.24) translate(4%, -3%); }
        }
        @keyframes bleepGlowPulse {
          0%, 100% {
            box-shadow:
              0 0 22px rgba(125, 211, 252, 0.58),
              0 0 44px rgba(192, 132, 252, 0.34),
              inset -10px -12px 22px rgba(99, 102, 241, 0.28),
              inset 10px 10px 20px rgba(255, 255, 255, 0.72);
          }
          50% {
            box-shadow:
              0 0 32px rgba(96, 165, 250, 0.80),
              0 0 64px rgba(244, 114, 182, 0.45),
              inset -12px -10px 26px rgba(139, 92, 246, 0.38),
              inset 12px 12px 22px rgba(255, 255, 255, 0.86);
          }
        }
        .bleep-orb {
          position: relative;
          overflow: hidden;
          border-radius: 56% 44% 52% 48% / 48% 58% 42% 52%;
          background:
            radial-gradient(circle at 28% 24%, rgba(255, 255, 255, 0.92), transparent 36%),
            radial-gradient(circle at 72% 28%, rgba(125, 211, 252, 0.96), transparent 58%),
            radial-gradient(circle at 74% 78%, rgba(196, 181, 253, 0.96), transparent 56%),
            radial-gradient(circle at 26% 74%, rgba(167, 243, 208, 0.90), transparent 54%),
            radial-gradient(circle at 50% 50%, rgba(253, 186, 164, 0.86), rgba(224, 242, 254, 0.95));
          animation:
            bleepMorph 5.4s ease-in-out infinite,
            bleepTwitch 3.1s ease-in-out infinite,
            bleepGlowPulse 2.6s ease-in-out infinite;
          will-change: transform, border-radius, box-shadow;
        }
        .bleep-orb::before {
          content: '';
          position: absolute;
          inset: -26%;
          background: conic-gradient(
            from 0deg,
            rgba(255, 168, 138, 0.85),
            rgba(125, 211, 252, 0.92),
            rgba(167, 139, 250, 0.88),
            rgba(134, 239, 172, 0.78),
            rgba(255, 168, 138, 0.85)
          );
          filter: blur(11px);
          opacity: 0.78;
          mix-blend-mode: hard-light;
          animation: bleepSwirlA 4.2s linear infinite;
        }
        .bleep-orb::after {
          content: '';
          position: absolute;
          inset: -18%;
          background:
            radial-gradient(circle at 30% 22%, rgba(255, 255, 255, 0.95) 0%, rgba(255, 255, 255, 0) 34%),
            conic-gradient(
              from 180deg,
              rgba(56, 189, 248, 0.65),
              rgba(244, 114, 182, 0.60),
              rgba(250, 204, 21, 0.45),
              rgba(56, 189, 248, 0.65)
            );
          filter: blur(7px);
          opacity: 0.72;
          mix-blend-mode: screen;
          animation: bleepSwirlB 3.4s linear infinite;
        }
      `}</style>

      <div className="bleep-fab-wrap" style={{ position: 'fixed', right: 20, bottom: 66, zIndex: 80 }}>
        {open && (
          <div
            role="dialog"
            aria-label="Bleep AI Chat"
            style={{
              width: 'min(372px, calc(100vw - 28px))',
              height: isEmpty ? '430px' : 'min(520px, calc(100dvh - 96px))',
              marginBottom: 12,
              borderRadius: 28,
              background: '#ffffff',
              border: '1px solid rgba(15, 23, 42, 0.06)',
              boxShadow: '0 24px 64px rgba(15, 23, 42, 0.14), 0 4px 16px rgba(15, 23, 42, 0.05)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              transition: 'height 220ms ease',
            }}
          >
            <div
              style={{
                padding: '14px 16px 6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                {!isEmpty && (
                  <>
                    <span className="bleep-orb" style={{ width: 22, height: 22, display: 'inline-block' }} />
                    <span style={{ fontSize: 13.5, fontWeight: 600, color: '#0f172a' }}>Bleep</span>
                    <button
                      type="button"
                      onClick={() => setMessages([])}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#94a3b8',
                        fontSize: 11.5,
                        cursor: 'pointer',
                        padding: '2px 4px',
                      }}
                    >
                      New
                    </button>
                  </>
                )}
              </div>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  onClick={async () => {
                    const msg = await requestNotifications()
                    setMessages((m) => [...m, { role: 'assistant', text: msg }])
                  }}
                  style={{
                    border: '1px solid rgba(15,23,42,0.08)',
                    background: notifPerm === 'granted' ? '#f0fdf4' : '#f8fafc',
                    color: notifPerm === 'granted' ? '#15803d' : '#475569',
                    borderRadius: 999,
                    padding: '4px 10px',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {notifPerm === 'granted' ? 'Alerts on' : 'Alerts'}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close Bleep"
                  style={{
                    border: 'none',
                    background: '#f1f5f9',
                    color: '#475569',
                    width: 26,
                    height: 26,
                    borderRadius: 999,
                    fontSize: 16,
                    lineHeight: 1,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  ×
                </button>
              </div>
            </div>

            {isEmpty ? (
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  alignItems: 'center',
                  padding: '0 18px 8px',
                  gap: 18,
                }}
              >
                <div className="bleep-orb" style={{ width: 82, height: 82 }} />
                <div
                  style={{
                    fontSize: 21,
                    fontWeight: 500,
                    letterSpacing: '-0.02em',
                    color: '#0f172a',
                    textAlign: 'center',
                  }}
                >
                  Ask Bleep anything
                </div>
              </div>
            ) : (
              <div
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  padding: '8px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                {messages.map((m, i) => (
                  <div
                    key={i}
                    style={{
                      alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                      maxWidth: '88%',
                      padding: '9px 13px',
                      borderRadius: m.role === 'user' ? '18px 18px 6px 18px' : '18px 18px 18px 6px',
                      background: m.role === 'user' ? '#0f172a' : '#f8fafc',
                      color: m.role === 'user' ? '#ffffff' : '#0f172a',
                      border: m.role === 'user' ? 'none' : '1px solid rgba(15,23,42,0.06)',
                      fontSize: 13,
                      lineHeight: 1.45,
                      whiteSpace: 'pre-line',
                    }}
                  >
                    <div>{m.text}</div>
                    {m.actions?.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 8 }}>
                        {m.actions.map((act, ai) => (
                          <button
                            key={ai}
                            type="button"
                            onClick={() => handleAction(act)}
                            style={{
                              border: '1px solid rgba(15,23,42,0.10)',
                              background: '#ffffff',
                              color: '#0f172a',
                              borderRadius: 999,
                              padding: '4px 10px',
                              fontSize: 11.5,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            {act.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                <div ref={bottomRef} />
              </div>
            )}

            {isEmpty && (
              <div
                className="bleep-card-strip"
                style={{
                  display: 'flex',
                  gap: 9,
                  overflowX: 'auto',
                  padding: '0 16px 12px',
                  scrollbarWidth: 'none',
                }}
              >
                {PROMPT_CARDS.map((card) => (
                  <button
                    key={card.prompt}
                    type="button"
                    onClick={() => handleSend(card.prompt)}
                    style={{
                      flex: '0 0 176px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      textAlign: 'left',
                      padding: '12px 13px',
                      borderRadius: 16,
                      border: '1px solid rgba(15,23,42,0.08)',
                      background: '#ffffff',
                      boxShadow: '0 2px 8px rgba(15,23,42,0.03)',
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12.5,
                        fontWeight: 500,
                        lineHeight: 1.32,
                        color: '#1e293b',
                        whiteSpace: 'pre-line',
                      }}
                    >
                      {card.label}
                    </span>
                    <span style={{ fontSize: 14, color: card.color, flexShrink: 0 }} aria-hidden="true">
                      {card.icon}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleSend()
              }}
              style={{
                margin: '0 14px 14px',
                padding: '6px 6px 6px 16px',
                borderRadius: 999,
                border: '1px solid rgba(15,23,42,0.08)',
                background: '#ffffff',
                boxShadow: '0 6px 20px rgba(15,23,42,0.06)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Message"
                style={{
                  flex: 1,
                  border: 'none',
                  background: 'transparent',
                  fontSize: 14,
                  color: '#0f172a',
                  outline: 'none',
                  minWidth: 0,
                }}
              />
              <button
                type="submit"
                aria-label="Send message"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 999,
                  border: 'none',
                  background: '#0f172a',
                  color: '#ffffff',
                  fontSize: 15,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                ↑
              </button>
            </form>
          </div>
        )}

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? 'Close Bleep AI Chat' : 'Open Bleep AI Chat'}
          style={{
            marginLeft: 'auto',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 14px 8px 9px',
            borderRadius: 999,
            border: '1px solid rgba(15,23,42,0.08)',
            background: '#ffffff',
            color: '#0f172a',
            boxShadow: '0 10px 28px rgba(15,23,42,0.14)',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <span className="bleep-orb" style={{ width: 20, height: 20, display: 'inline-block' }} />
          <span>Bleep</span>
          {badgeCount > 0 && !open && (
            <span
              style={{
                background: '#ef4444',
                color: '#fff',
                borderRadius: 999,
                padding: '1px 6px',
                fontSize: 10.5,
                fontWeight: 700,
              }}
            >
              {badgeCount}
            </span>
          )}
        </button>
      </div>
    </>
  )
}
