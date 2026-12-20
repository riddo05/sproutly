const CACHE_PREFIX = 'sproutly_bootstrap_v1_'

export function readBootstrapCache(userId) {
  if (!userId) return null
  try {
    const raw = window.localStorage.getItem(CACHE_PREFIX + userId)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function writeBootstrapCache(userId, data) {
  if (!userId || !data) return
  try {
    window.localStorage.setItem(CACHE_PREFIX + userId, JSON.stringify(data))
  } catch {
    // Ignore storage quota errors
  }
}

export function clearBootstrapCache(userId) {
  try {
    if (userId) {
      window.localStorage.removeItem(CACHE_PREFIX + userId)
    } else {
      Object.keys(window.localStorage)
        .filter((k) => k.startsWith(CACHE_PREFIX))
        .forEach((k) => window.localStorage.removeItem(k))
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Keeps app data synced every 30s while the tab is visible,
 * and triggers an immediate sync on tab focus or network reconnect.
 */
export function startBackgroundSync(refreshFn, intervalMs = 30000) {
  const run = () => {
    if (document.visibilityState === 'visible') {
      Promise.resolve(refreshFn()).catch(() => {})
    }
  }
  const timer = window.setInterval(run, intervalMs)
  window.addEventListener('focus', run)
  window.addEventListener('online', run)
  document.addEventListener('visibilitychange', run)
  return () => {
    window.clearInterval(timer)
    window.removeEventListener('focus', run)
    window.removeEventListener('online', run)
    document.removeEventListener('visibilitychange', run)
  }
}
