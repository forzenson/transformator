import { describe, expect, it, vi } from 'vitest'
import { getToken, setToken } from '../auth/token'
import { mockFetch } from '../test/fetch'
import { ApiError, request } from './client'

describe('request', () => {
  it('parses the API error shape into an ApiError', async () => {
    mockFetch({ 'GET /api/goals/x': { status: 404, body: { error: { code: 'not_found', message: 'no such goal' } } } })
    const err = await request('/api/goals/x').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 404, code: 'not_found', message: 'no such goal' })
  })

  it('still throws an ApiError when the body is not the API shape', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>Bad gateway</html>', { status: 502 })),
    )
    await expect(request('/api/me')).rejects.toMatchObject({ status: 502, code: 'http_502' })
  })

  it('turns a failed fetch into a network ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
    )
    await expect(request('/api/me')).rejects.toMatchObject({ status: 0, code: 'network' })
  })

  it('sends the Bearer token and JSON body, and answers undefined for 204', async () => {
    setToken('t0k')
    const fetch = mockFetch({ 'DELETE /api/goals/g1': { status: 204 } })
    await expect(request('/api/goals/g1', { method: 'DELETE' })).resolves.toBeUndefined()
    const init = fetch.mock.calls[0]?.[1]
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer t0k')
  })

  it('leaves the token off public calls', async () => {
    setToken('t0k')
    const fetch = mockFetch({ 'GET /api/public/shares/abc': { body: {} } })
    await request('/api/public/shares/abc', { auth: false })
    expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).has('Authorization')).toBe(false)
  })

  it('drops the token on a 401 so the app signs out', async () => {
    setToken('expired')
    mockFetch({
      'GET /api/me': { status: 401, body: { error: { code: 'unauthenticated', message: 'session expired' } } },
    })
    await expect(request('/api/me')).rejects.toMatchObject({ status: 401, code: 'unauthenticated' })
    expect(getToken()).toBeNull()
  })
})
