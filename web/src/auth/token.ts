// The session token lives in localStorage so the installed PWA stays signed
// in. Listeners hear every change, including a 401 clearing it from the API
// client, and changes made in another tab.

const KEY = 'transformator.token'
const listeners = new Set<() => void>()

export function getToken(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function setToken(token: string) {
  localStorage.setItem(KEY, token)
  emit()
}

export function clearToken() {
  localStorage.removeItem(KEY)
  emit()
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

function emit() {
  for (const l of listeners) l()
}
