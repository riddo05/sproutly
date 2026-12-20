import { useEffect, useMemo, useState } from 'react'
import { emitEcosystemUpdate } from '../ecosystem'

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

const DISPLAY_FONT = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
const MONO_FONT = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace'

function PenIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

function CustomCheckbox({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      style={{
        width: 26,
        height: 26,
        borderRadius: 8,
        flexShrink: 0,
        marginTop: 1,
        border: checked ? '2px solid #15803d' : '2px solid #94a3b8',
        background: checked ? '#15803d' : '#ffffff',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        padding: 0,
        transition: 'background 140ms ease, border-color 140ms ease, transform 120ms ease',
      }}
    >
      {checked && <CheckIcon />}
    </button>
  )
}

const iconBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 34,
  height: 34,
  borderRadius: 9,
  border: 'none',
  background: 'rgba(15,23,42,0.035)',
  color: '#475569',
  cursor: 'pointer',
  padding: 0,
  transition: 'background 120ms ease, color 120ms ease',
}

const trashBtn = {
  ...iconBtn,
  background: 'rgba(220,38,38,0.06)',
  color: '#dc2626',
}

export default function NestedWorkTree({ user, seedSubjects = [], todayItems = [], onTeachTopic, onFocusTopic }) {
  const storageKey = `sproutly_nested_work_v1:${user?.id || 'guest'}`

  const [subjects, setSubjects] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null')
      if (Array.isArray(saved) && saved.length) return saved
    } catch {
      return []
    }
    if (seedSubjects.length) {
      return seedSubjects.map((s) => ({
        id: `subj-${s.id || uid()}`,
        name: s.name,
        chapters: [{ id: uid(), title: 'Chapter 1', tasks: [] }],
      }))
    }
    return []
  })

  const [mode, setMode] = useState('task')
  const [formSubjectId, setFormSubjectId] = useState(() => subjects[0]?.id || '')
  const [formChapterId, setFormChapterId] = useState(() => subjects[0]?.chapters?.[0]?.id || '')
  const [subjectInput, setSubjectInput] = useState('')
  const [chapterInput, setChapterInput] = useState('')
  const [taskTitle, setTaskTitle] = useState('')
  const [taskNotes, setTaskNotes] = useState('')
  const [taskDue, setTaskDue] = useState('')
  const [editing, setEditing] = useState(null)
  const [query, setQuery] = useState('')


  useEffect(() => {
    if (!Array.isArray(seedSubjects) || seedSubjects.length === 0) return
    setSubjects((prev) => {
      let changed = false
      const next = prev.map((s) => ({
        ...s,
        chapters: (s.chapters || []).map((c) => ({ ...c, tasks: [...(c.tasks || [])] })),
      }))

      for (const dbSubj of seedSubjects) {
        const dbTopics = dbSubj.topics || []
        if (!dbTopics.length) continue
        const sName = (dbSubj.name || '').trim()
        if (!sName) continue
        let target = next.find((s) => (s.name || '').trim().toLowerCase() === sName.toLowerCase())
        if (!target) {
          target = {
            id: `subj-db-${dbSubj.id || sName.toLowerCase().replace(/\s+/g, '-')}`,
            name: sName,
            chapters: [],
          }
          next.push(target)
          changed = true
        }
        let ch = target.chapters.find((c) => (c.title || '').trim().toLowerCase() === 'topics')
        if (!ch) {
          ch = { id: `ch-db-${dbSubj.id || sName.toLowerCase()}`, title: 'Topics', tasks: [] }
          target.chapters.push(ch)
          changed = true
        }
        for (const tp of dbTopics) {
          const tTitle = (tp.name || tp.title || '').trim()
          if (!tTitle) continue
          const exists = target.chapters.some((c) =>
            (c.tasks || []).some((t) => (t.title || '').trim().toLowerCase() === tTitle.toLowerCase()),
          )
          if (!exists) {
            ch.tasks.push({
              id: `task-db-${tp.id || tTitle.toLowerCase().replace(/\s+/g, '-')}`,
              title: tTitle,
              notes: '',
              due: tp.due_date || '',
              done: (tp.freshness ?? 0) >= 0.9,
              fromDb: true,
              topicId: tp.id,
            })
            changed = true
          }
        }
      }
      return changed ? next : prev
    })
  }, [seedSubjects])

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(subjects))
      emitEcosystemUpdate({ source: 'work' })
    } catch {
      return
    }
  }, [subjects, storageKey])

  useEffect(() => {
    if (!subjects.length) {
      setFormSubjectId('')
      setFormChapterId('')
      return
    }
    const active = subjects.find((s) => s.id === formSubjectId) || subjects[0]
    if (active.id !== formSubjectId) setFormSubjectId(active.id)
    if (!active.chapters.some((ch) => ch.id === formChapterId)) {
      setFormChapterId(active.chapters[0]?.id || '')
    }
  }, [subjects, formSubjectId, formChapterId])

  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === formSubjectId) || subjects[0] || null,
    [subjects, formSubjectId],
  )

  function handleSave(e) {
    e.preventDefault()

    if (mode === 'subject') {
      const name = subjectInput.trim()
      if (!name) return
      const chId = uid()
      const created = { id: uid(), name, chapters: [{ id: chId, title: 'Chapter 1', tasks: [] }] }
      setSubjects((prev) => [...prev, created])
      setFormSubjectId(created.id)
      setFormChapterId(chId)
      setSubjectInput('')
      setMode('chapter')
      return
    }

    if (mode === 'chapter') {
      const title = chapterInput.trim()
      if (!title || !activeSubject) return
      const chId = uid()
      setSubjects((prev) =>
        prev.map((s) =>
          s.id !== activeSubject.id
            ? s
            : { ...s, chapters: [...s.chapters, { id: chId, title, tasks: [] }] },
        ),
      )
      setFormChapterId(chId)
      setChapterInput('')
      setMode('task')
      return
    }

    const title = taskTitle.trim()
    if (!title || !activeSubject) return
    const targetChId = formChapterId || activeSubject.chapters[0]?.id
    if (!targetChId) return

    setSubjects((prev) =>
      prev.map((s) =>
        s.id !== activeSubject.id
          ? s
          : {
              ...s,
              chapters: s.chapters.map((ch) =>
                ch.id !== targetChId
                  ? ch
                  : {
                      ...ch,
                      tasks: [
                        ...ch.tasks,
                        { id: uid(), title, notes: taskNotes.trim(), due: taskDue || '', done: false },
                      ],
                    },
              ),
            },
      ),
    )
    setTaskTitle('')
    setTaskNotes('')
    setTaskDue('')
  }

  function toggleTask(subjectId, chapterId, taskId) {
    setSubjects((prev) =>
      prev.map((s) =>
        s.id !== subjectId
          ? s
          : {
              ...s,
              chapters: s.chapters.map((ch) =>
                ch.id !== chapterId
                  ? ch
                  : {
                      ...ch,
                      tasks: ch.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)),
                    },
              ),
            },
      ),
    )
  }

  function deleteSubject(subjectId) {
    setSubjects((prev) => prev.filter((s) => s.id !== subjectId))
  }

  function deleteChapter(subjectId, chapterId) {
    setSubjects((prev) =>
      prev.map((s) =>
        s.id !== subjectId ? s : { ...s, chapters: s.chapters.filter((ch) => ch.id !== chapterId) },
      ),
    )
  }

  function deleteTask(subjectId, chapterId, taskId) {
    setSubjects((prev) =>
      prev.map((s) =>
        s.id !== subjectId
          ? s
          : {
              ...s,
              chapters: s.chapters.map((ch) =>
                ch.id !== chapterId ? ch : { ...ch, tasks: ch.tasks.filter((t) => t.id !== taskId) },
              ),
            },
      ),
    )
  }

  function commitEdit(e) {
    e.preventDefault()
    if (!editing) return
    const val = editing.value.trim()
    if (!val) return setEditing(null)

    if (editing.kind === 'subject') {
      setSubjects((prev) => prev.map((s) => (s.id === editing.subjectId ? { ...s, name: val } : s)))
    } else if (editing.kind === 'chapter') {
      setSubjects((prev) =>
        prev.map((s) =>
          s.id !== editing.subjectId
            ? s
            : {
                ...s,
                chapters: s.chapters.map((ch) =>
                  ch.id === editing.chapterId ? { ...ch, title: val } : ch,
                ),
              },
        ),
      )
    } else if (editing.kind === 'task') {
      setSubjects((prev) =>
        prev.map((s) =>
          s.id !== editing.subjectId
            ? s
            : {
                ...s,
                chapters: s.chapters.map((ch) =>
                  ch.id !== editing.chapterId
                    ? ch
                    : {
                        ...ch,
                        tasks: ch.tasks.map((t) =>
                          t.id === editing.taskId
                            ? { ...t, title: val, notes: (editing.notes || '').trim(), due: editing.due || '' }
                            : t,
                        ),
                      },
                ),
              },
        ),
      )
    }
    setEditing(null)
  }

  const q = query.trim().toLowerCase()

  const filteredSubjects = useMemo(() => {
    if (!q) return subjects
    return subjects
      .map((subj) => {
        const subjMatch = subj.name.toLowerCase().includes(q)
        const matchingChapters = subj.chapters
          .map((ch) => {
            const chMatch = ch.title.toLowerCase().includes(q)
            const matchingTasks = ch.tasks.filter(
              (t) =>
                t.title.toLowerCase().includes(q) ||
                (t.notes || '').toLowerCase().includes(q) ||
                (t.due || '').toLowerCase().includes(q),
            )
            if (subjMatch || chMatch) return ch
            if (matchingTasks.length) return { ...ch, tasks: matchingTasks }
            return null
          })
          .filter(Boolean)
        if (subjMatch || matchingChapters.length) {
          return { ...subj, chapters: subjMatch ? subj.chapters : matchingChapters }
        }
        return null
      })
      .filter(Boolean)
  }, [subjects, q])

  const filteredTodayItems = useMemo(() => {
    if (!q) return todayItems
    return todayItems.filter(
      (it) =>
        (it.title || '').toLowerCase().includes(q) ||
        (it.reason || '').toLowerCase().includes(q),
    )
  }, [todayItems, q])

  return (
    <>
      <style>{`
        .nwt-split {
          height: calc(100dvh - 148px);
          min-height: 460px;
          align-items: start;
        }
        .nwt-left {
          height: 100%;
          overflow-y: auto;
          padding-right: 4px;
          padding-bottom: 96px;
          scrollbar-width: none;
          -ms-overflow-style: none;
        }
        .nwt-left::-webkit-scrollbar { display: none; }
        .nwt-right {
          padding: 16px 18px !important;
          gap: 10px !important;
          overflow: visible;
          scrollbar-width: none;
        }
        .nwt-right::-webkit-scrollbar { display: none; }
        .nwt-right .field { gap: 4px; margin: 0; }
        .nwt-right .field label { font-size: 12.5px; }
        .nwt-right .form-control { padding: 8px 11px; font-size: 13.5px; }
        .nwt-row-2 {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }
        .nwt-search-wrap {
          position: sticky;
          top: 0;
          z-index: 10;
          padding: 2px 0 12px;
          background: linear-gradient(180deg, #ffffff 74%, rgba(255,255,255,0));
        }
        .nwt-search {
          width: 100%;
          max-width: 300px;
          display: flex;
          align-items: center;
          gap: 9px;
          padding: 9px 13px;
          border-radius: 999px;
          background: #f8fafc;
          border: 1.5px solid rgba(15,23,42,0.09);
          box-shadow: 0 4px 14px rgba(15,23,42,0.04);
          transition: border-color 150ms ease, box-shadow 150ms ease, background 150ms ease;
        }
        .nwt-search:focus-within {
          background: #ffffff;
          border-color: #15803d;
          box-shadow: 0 0 0 4px rgba(21,128,61,0.12), 0 8px 22px rgba(15,23,42,0.06);
        }
        .nwt-task-card {
          transition: transform 140ms ease, box-shadow 140ms ease, border-color 140ms ease;
        }
        .nwt-task-card:hover {
          transform: translateY(-1.5px);
          box-shadow: 0 8px 20px rgba(15,23,42,0.07);
          border-color: rgba(15,23,42,0.14);
        }
        .nwt-left button:active {
          transform: scale(0.92);
        }
        @media (max-width: 879px) {
          .nwt-split { height: auto; }
          .nwt-left { overflow-y: visible; padding-right: 0; }
        }
      `}</style>
      <div className="grid-12 nwt-split">
        <div className="span-7 stack-md nwt-left">
          <div className="nwt-search-wrap">
            <div className="nwt-search">
              <span style={{ color: '#64748b', display: 'inline-flex' }}>
                <SearchIcon />
              </span>
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search subjects, chapters, tasks, or notes..."
                aria-label="Search work"
                style={{
                  flex: 1,
                  border: 'none',
                  background: 'transparent',
                  fontFamily: DISPLAY_FONT,
                  fontSize: 14.5,
                  color: '#0f172a',
                  outline: 'none',
                  minWidth: 0,
                }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  style={{
                    border: 'none',
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                    background: 'rgba(15,23,42,0.08)',
                    color: '#475569',
                    fontSize: 15,
                    lineHeight: 1,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  ×
                </button>
              )}
            </div>
          </div>
        {filteredSubjects.length === 0 ? (
          <div className="panel" style={{ padding: 24 }}>
            <p className="record-meta" style={{ margin: 0, fontSize: 15 }}>
              {q ? `No matches for "${query}".` : 'No subjects yet. Add a subject on the right, then chapters and tasks inside it.'}
            </p>
          </div>
        ) : (
          filteredSubjects.map((subj) => {
            const total = subj.chapters.reduce((acc, ch) => acc + ch.tasks.length, 0)
            const done = subj.chapters.reduce((acc, ch) => acc + ch.tasks.filter((t) => t.done).length, 0)

            return (
              <section
                key={subj.id}
                style={{
                  border: '1.5px solid rgba(15,23,42,0.12)',
                  borderRadius: 20,
                  padding: '20px 20px 18px',
                  background: '#ffffff',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  {editing?.kind === 'subject' && editing.subjectId === subj.id ? (
                    <form onSubmit={commitEdit} style={{ flex: 1 }}>
                      <input
                        autoFocus
                        className="form-control"
                        style={{ fontFamily: DISPLAY_FONT, fontSize: 22, fontWeight: 700 }}
                        value={editing.value}
                        onChange={(e) => setEditing((p) => ({ ...p, value: e.target.value }))}
                        onBlur={commitEdit}
                      />
                    </form>
                  ) : (
                    <div>
                      <div
                        style={{
                          fontFamily: MONO_FONT,
                          fontSize: 10.5,
                          fontWeight: 600,
                          letterSpacing: '0.1em',
                          textTransform: 'uppercase',
                          color: '#64748b',
                          marginBottom: 2,
                        }}
                      >
                        Subject · {done}/{total} done
                      </div>
                      <h2
                        style={{
                          margin: 0,
                          fontFamily: DISPLAY_FONT,
                          fontSize: 26,
                          fontWeight: 750,
                          letterSpacing: '-0.025em',
                          lineHeight: 1.15,
                          color: '#0f172a',
                          textTransform: 'capitalize',
                        }}
                      >
                        {subj.name}
                      </h2>
                    </div>
                  )}

                  <div style={{ display: 'inline-flex', gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      title="Edit subject"
                      aria-label={`Edit ${subj.name}`}
                      onClick={() => setEditing({ kind: 'subject', subjectId: subj.id, value: subj.name })}
                      style={iconBtn}
                    >
                      <PenIcon />
                    </button>
                    <button
                      type="button"
                      title="Delete subject"
                      aria-label={`Delete ${subj.name}`}
                      onClick={() => deleteSubject(subj.id)}
                      style={trashBtn}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </div>

                {subj.chapters.map((ch) => (
                  <div
                    key={ch.id}
                    style={{
                      marginLeft: 10,
                      border: '1px solid rgba(15,23,42,0.09)',
                      borderRadius: 16,
                      padding: 15,
                      background: '#f8fafc',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 11,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      {editing?.kind === 'chapter' && editing.chapterId === ch.id ? (
                        <form onSubmit={commitEdit} style={{ flex: 1 }}>
                          <input
                            autoFocus
                            className="form-control"
                            style={{ fontFamily: DISPLAY_FONT, fontSize: 17, fontWeight: 700 }}
                            value={editing.value}
                            onChange={(e) => setEditing((p) => ({ ...p, value: e.target.value }))}
                            onBlur={commitEdit}
                          />
                        </form>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 9 }}>
                          <span
                            style={{
                              fontFamily: DISPLAY_FONT,
                              fontSize: 17.5,
                              fontWeight: 700,
                              letterSpacing: '-0.015em',
                              color: '#1e293b',
                            }}
                          >
                            {ch.title}
                          </span>
                          <span style={{ fontFamily: MONO_FONT, fontSize: 11.5, color: '#94a3b8' }}>
                            {ch.tasks.filter((t) => t.done).length}/{ch.tasks.length}
                          </span>
                        </div>
                      )}
                      <div style={{ display: 'inline-flex', gap: 6, flexShrink: 0 }}>
                        <button
                          type="button"
                          title="Edit chapter"
                          aria-label={`Edit ${ch.title}`}
                          onClick={() =>
                            setEditing({ kind: 'chapter', subjectId: subj.id, chapterId: ch.id, value: ch.title })
                          }
                          style={iconBtn}
                        >
                          <PenIcon />
                        </button>
                        <button
                          type="button"
                          title="Delete chapter"
                          aria-label={`Delete ${ch.title}`}
                          onClick={() => deleteChapter(subj.id, ch.id)}
                          style={trashBtn}
                        >
                          <TrashIcon />
                        </button>
                      </div>
                    </div>

                    {ch.tasks.length === 0 ? (
                      <div style={{ fontSize: 13.5, color: '#94a3b8', padding: '4px 6px' }}>
                        No tasks in this chapter yet.
                      </div>
                    ) : (
                      ch.tasks.map((t) =>
                        editing?.kind === 'task' && editing.taskId === t.id ? (
                          <form
                            key={t.id}
                            onSubmit={commitEdit}
                            style={{
                              marginLeft: 8,
                              border: '1.5px solid #15803d',
                              borderRadius: 14,
                              padding: 13,
                              background: '#ffffff',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 8,
                            }}
                          >
                            <input
                              autoFocus
                              className="form-control"
                              style={{ fontFamily: DISPLAY_FONT, fontSize: 15.5, fontWeight: 600 }}
                              value={editing.value}
                              onChange={(e) => setEditing((p) => ({ ...p, value: e.target.value }))}
                            />
                            <textarea
                              rows={2}
                              className="form-control"
                              placeholder="Notes (optional)"
                              value={editing.notes || ''}
                              onChange={(e) => setEditing((p) => ({ ...p, notes: e.target.value }))}
                            />
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                              <input
                                type="date"
                                className="form-control"
                                style={{ maxWidth: 175, fontFamily: MONO_FONT, fontSize: 12.5 }}
                                value={editing.due || ''}
                                onChange={(e) => setEditing((p) => ({ ...p, due: e.target.value }))}
                              />
                              <div style={{ display: 'inline-flex', gap: 6 }}>
                                <button type="button" className="btn-ghost btn-sm" onClick={() => setEditing(null)}>
                                  Cancel
                                </button>
                                <button type="submit" className="btn-primary btn-sm">
                                  Save
                                </button>
                              </div>
                            </div>
                          </form>
                        ) : (
                          <div
                            key={t.id}
                            className="nwt-task-card"
                            style={{
                              marginLeft: 8,
                              border: '1px solid rgba(15,23,42,0.08)',
                              borderRadius: 14,
                              padding: '14px 16px',
                              background: '#ffffff',
                              boxShadow: t.done ? 'none' : '0 2px 6px rgba(15,23,42,0.03)',
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: 13,
                            }}
                          >
                            <CustomCheckbox
                              checked={t.done}
                              onChange={() => toggleTask(subj.id, ch.id, t.id)}
                              label={`Mark ${t.title} as ${t.done ? 'not done' : 'done'}`}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div
                                style={{
                                  fontFamily: DISPLAY_FONT,
                                  fontSize: 16.5,
                                  fontWeight: 650,
                                  letterSpacing: '-0.01em',
                                  lineHeight: 1.3,
                                  color: t.done ? '#94a3b8' : '#0f172a',
                                  textDecoration: t.done ? 'line-through' : 'none',
                                  wordBreak: 'break-word',
                                }}
                              >
                                {t.title}
                              </div>
                              {t.notes && (
                                <div
                                  style={{
                                    marginTop: 5,
                                    fontSize: 13.5,
                                    lineHeight: 1.45,
                                    color: '#475569',
                                    whiteSpace: 'pre-wrap',
                                  }}
                                >
                                  {t.notes}
                                </div>
                              )}
                              {t.due && (
                                <span
                                  style={{
                                    display: 'inline-block',
                                    marginTop: 8,
                                    padding: '3px 8px',
                                    borderRadius: 6,
                                    background: '#f1f5f9',
                                    fontFamily: MONO_FONT,
                                    fontSize: 11.5,
                                    fontWeight: 600,
                                    color: '#475569',
                                    letterSpacing: '0.02em',
                                  }}
                                >
                                  DUE {t.due}
                                </span>
                              )}
                            </div>
                            <div style={{ display: 'inline-flex', gap: 6, flexShrink: 0 }}>
                              <button
                                type="button"
                                title="Edit task"
                                aria-label={`Edit ${t.title}`}
                                onClick={() =>
                                  setEditing({
                                    kind: 'task',
                                    subjectId: subj.id,
                                    chapterId: ch.id,
                                    taskId: t.id,
                                    value: t.title,
                                    notes: t.notes || '',
                                    due: t.due || '',
                                  })
                                }
                                style={iconBtn}
                              >
                                <PenIcon />
                              </button>
                              <button
                                type="button"
                                title="Delete task"
                                aria-label={`Delete ${t.title}`}
                                onClick={() => deleteTask(subj.id, ch.id, t.id)}
                                style={trashBtn}
                              >
                                <TrashIcon />
                              </button>
                            </div>
                          </div>
                        ),
                      )
                    )}
                  </div>
                ))}
              </section>
            )
          })
        )}

        
      </div>

      <form className="span-5 panel form-stack nwt-right" onSubmit={handleSave}>
        <div className="panel-header spread-row" style={{ marginBottom: 0 }}>
          <h2 className="section-heading" style={{ margin: 0, fontFamily: DISPLAY_FONT, fontSize: 20 }}>
            Add {mode}
          </h2>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 4,
            padding: 4,
            borderRadius: 12,
            background: '#f1f5f9',
          }}
        >
          {['subject', 'chapter', 'task'].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              style={{
                border: 'none',
                borderRadius: 9,
                padding: '8px 10px',
                fontFamily: DISPLAY_FONT,
                fontSize: 13.5,
                fontWeight: 650,
                textTransform: 'capitalize',
                cursor: 'pointer',
                background: mode === m ? '#ffffff' : 'transparent',
                color: mode === m ? '#0f172a' : '#64748b',
                boxShadow: mode === m ? '0 1px 4px rgba(15,23,42,0.08)' : 'none',
              }}
            >
              {m}
            </button>
          ))}
        </div>

        {mode === 'subject' && (
          <div className="field">
            <label htmlFor="nested-subject">Subject name</label>
            <input
              id="nested-subject"
              type="text"
              required
              className="form-control"
              placeholder="e.g. Biology"
              value={subjectInput}
              onChange={(e) => setSubjectInput(e.target.value)}
            />
          </div>
        )}

        {mode === 'chapter' && (
          <>
            <div className="field">
              <label htmlFor="nested-ch-subject">Subject</label>
              <select
                id="nested-ch-subject"
                className="form-control"
                value={formSubjectId}
                onChange={(e) => setFormSubjectId(e.target.value)}
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="nested-chapter">Chapter</label>
              <input
                id="nested-chapter"
                type="text"
                required
                className="form-control"
                placeholder="e.g. Chapter 12"
                value={chapterInput}
                onChange={(e) => setChapterInput(e.target.value)}
              />
            </div>
          </>
        )}

        {mode === 'task' && (
          <>
            <div className="nwt-row-2">
              <div className="field">
                <label htmlFor="nested-t-subject">Subject</label>
                <select
                  id="nested-t-subject"
                  className="form-control"
                  value={formSubjectId}
                  onChange={(e) => setFormSubjectId(e.target.value)}
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="nested-t-chapter">Chapter</label>
                <select
                  id="nested-t-chapter"
                  className="form-control"
                  value={formChapterId}
                  onChange={(e) => setFormChapterId(e.target.value)}
                >
                  {(activeSubject?.chapters || []).map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="nested-task-title">Title</label>
              <input
                id="nested-task-title"
                type="text"
                required
                className="form-control"
                placeholder="e.g. page 10-28"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="nested-task-notes">Notes (optional)</label>
              <textarea
                id="nested-task-notes"
                rows={1}
                style={{ minHeight: 40, resize: 'none' }}
                className="form-control"
                placeholder="Key terms, reminders..."
                value={taskNotes}
                onChange={(e) => setTaskNotes(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="nested-task-due">Due date (optional)</label>
              <input
                id="nested-task-due"
                type="date"
                className="form-control"
                style={{ fontFamily: MONO_FONT }}
                value={taskDue}
                onChange={(e) => setTaskDue(e.target.value)}
              />
            </div>
          </>
        )}

        <button type="submit" className="btn-primary" style={{ fontFamily: DISPLAY_FONT, fontSize: 15 }}>
          Save {mode}
        </button>
      </form>
      </div>
    </>
  )
}
