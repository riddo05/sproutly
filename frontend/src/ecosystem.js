export const ECOSYSTEM_EVENT = 'sproutly:ecosystem'
export const NESTED_KEY_PREFIX = 'sproutly_nested_work_v1:'

export function getNestedWorkKey(userId) {
  return `${NESTED_KEY_PREFIX}${userId || 'guest'}`
}

export function readNestedWork(userId) {
  try {
    const keys = userId
      ? [getNestedWorkKey(userId)]
      : Object.keys(localStorage).filter((k) => k.startsWith(NESTED_KEY_PREFIX))
    const all = []
    keys.forEach((key) => {
      const parsed = JSON.parse(localStorage.getItem(key) || '[]')
      if (Array.isArray(parsed)) all.push(...parsed)
    })
    return all
  } catch {
    return []
  }
}

export function getNestedWorkStats(userId) {
  const boards = readNestedWork(userId)
  const todayStr = new Date().toISOString().slice(0, 10)
  let total = 0
  let done = 0
  let overdue = 0

  boards.forEach((subj) => {
    ;(subj.chapters || []).forEach((ch) => {
      ;(ch.tasks || []).forEach((t) => {
        total += 1
        if (t.done) done += 1
        else if (t.due && t.due < todayStr) overdue += 1
      })
    })
  })

  return { total, done, overdue }
}

export function emitEcosystemUpdate(detail = {}) {
  try {
    window.dispatchEvent(new CustomEvent(ECOSYSTEM_EVENT, { detail }))
  } catch {
    return
  }
}
