function getCookie(name) {
  const value = `; ${document.cookie}`
  const parts = value.split(`; ${name}=`)
  if (parts.length === 2) {
    return decodeURIComponent(parts.pop().split(';').shift())
  }
  return ''
}

export async function apiRequest(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase()
  const headers = { ...(options.headers || {}) }

  let body = options.body
  if (body && typeof body !== 'string') {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(body)
  }

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const csrf = getCookie('csrftoken')
    if (csrf) {
      headers['X-CSRFToken'] = csrf
    }
  }

  const response = await fetch(`/api${path}`, {
    ...options,
    method,
    headers,
    body,
    credentials: 'include',
  })

  const isJson = response.headers.get('content-type')?.includes('application/json')
  const data = isJson ? await response.json() : null

  if (!response.ok) {
    const message = data?.error || `Request failed (${response.status})`
    const err = new Error(message)
    err.status = response.status
    err.data = data
    throw err
  }

  return data
}

export const api = {
  me: () => apiRequest('/auth/me/'),
  login: (payload) => apiRequest('/auth/login/', { method: 'POST', body: payload }),
  register: (payload) => apiRequest('/auth/register/', { method: 'POST', body: payload }),
  logout: () => apiRequest('/auth/logout/', { method: 'POST' }),

  bootstrap: () => apiRequest('/bootstrap/'),
  dashboard: () => apiRequest('/dashboard/'),
  garden: () => apiRequest('/garden/'),
  nextDay: () => apiRequest('/garden/next-day/', { method: 'POST' }),
  loadStarter: () => apiRequest('/starter/', { method: 'POST' }),

  subjects: () => apiRequest('/subjects/'),
  createSubject: (payload) => apiRequest('/subjects/', { method: 'POST', body: payload }),
  updateSubject: (id, payload) => apiRequest(`/subjects/${id}/`, { method: 'PATCH', body: payload }),
  deleteSubject: (id) => apiRequest(`/subjects/${id}/`, { method: 'DELETE' }),
  createTopic: (payload) => apiRequest('/topics/', { method: 'POST', body: payload }),
  updateTopic: (id, payload) => apiRequest(`/topics/${id}/`, { method: 'PATCH', body: payload }),
  deleteTopic: (id) => apiRequest(`/topics/${id}/`, { method: 'DELETE' }),

  tasks: () => apiRequest('/tasks/'),
  createTask: (payload) => apiRequest('/tasks/', { method: 'POST', body: payload }),
  toggleTask: (id) => apiRequest(`/tasks/${id}/toggle/`, { method: 'POST' }),
  updateTask: (id, payload) => apiRequest(`/tasks/${id}/`, { method: 'PATCH', body: payload }),
  deleteTask: (id) => apiRequest(`/tasks/${id}/`, { method: 'DELETE' }),

  logFocus: (payload) => apiRequest('/focus/', { method: 'POST', body: payload }),
  teach: (payload) => apiRequest('/teach/', { method: 'POST', body: payload }),
  progress: () => apiRequest('/progress/'),
  ranking: (period = 'weekly') => apiRequest(`/ranking/?period=${encodeURIComponent(period)}`),

  updateProfile: (payload) => apiRequest('/profile/', { method: 'POST', body: payload }),
  updateSettings: (payload) => apiRequest('/settings/', { method: 'POST', body: payload }),
  deleteAccount: (payload) => apiRequest('/account/delete/', { method: 'POST', body: payload }),

  reviews: () => apiRequest('/reviews/'),
  submitReview: (payload) => apiRequest('/reviews/', { method: 'POST', body: payload }),
  deleteMyReview: () => apiRequest('/reviews/mine/', { method: 'POST' }),
}
