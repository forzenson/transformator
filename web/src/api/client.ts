import { getLang } from '../lib/i18n'
import { clearToken, getToken } from '../auth/token'

/** The API's error shape: `{"error": {"code": "not_found", "message": "…"}}`. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export const isApiError = (e: unknown, status?: number): e is ApiError =>
  e instanceof ApiError && (status === undefined || e.status === status)

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  /** Raw bytes to send instead of a JSON body (an uploaded picture). */
  blob?: Blob
  /** A multipart form (the browser sets its content type). */
  form?: FormData
  /** Send the Bearer token (default). Public endpoints pass false. */
  auth?: boolean
  signal?: AbortSignal
}

/**
 * request calls the API on the same origin (Vite proxies /api in dev) and
 * returns the parsed JSON, or undefined for 204. Failures throw ApiError; a
 * 401 on an authenticated call also drops the stored token, which sends the
 * app back to the sign-in screen.
 */
export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, blob, form, auth = true, signal } = opts
  // The coach writes goals in the app's language.
  const headers: Record<string, string> = { Accept: 'application/json', 'Accept-Language': getLang() }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (blob) headers['Content-Type'] = blob.type || 'application/octet-stream'
  const token = auth ? getToken() : null
  if (token) headers.Authorization = `Bearer ${token}`

  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers,
      body: form ?? blob ?? (body === undefined ? undefined : JSON.stringify(body)),
      signal,
    })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ApiError(0, 'network', 'Cannot reach the server. Check your connection.')
  }

  if (res.status === 204) return undefined as T

  const text = await res.text()
  let data: unknown = undefined
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = undefined
    }
  }

  if (!res.ok) {
    if (res.status === 401 && token) clearToken()
    throw toApiError(res.status, data)
  }
  return data as T
}

function toApiError(status: number, data: unknown): ApiError {
  if (typeof data === 'object' && data !== null && 'error' in data) {
    const err = (data as { error: unknown }).error
    if (typeof err === 'object' && err !== null) {
      const { code, message } = err as { code?: unknown; message?: unknown }
      if (typeof code === 'string') {
        return new ApiError(status, code, typeof message === 'string' ? message : code)
      }
    }
  }
  return new ApiError(status, 'http_' + status, `Request failed (${status})`)
}

/** Fetches an image that needs the token; the caller makes and revokes its object URL. */
export async function requestBlob(path: string, signal?: AbortSignal): Promise<Blob> {
  const token = getToken()
  const res = await fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal })
  if (res.status === 401 && token) clearToken()
  if (!res.ok) throw new ApiError(res.status, 'not_found', 'Could not load the photo.')
  return res.blob()
}
