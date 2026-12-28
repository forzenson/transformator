import { vi } from 'vitest'

type Reply = { status?: number; body?: unknown }
type Handler = (body: unknown) => Reply | Promise<Reply>
/** Keys are "METHOD /path", e.g. "POST /api/goals". */
export type Routes = Record<string, Handler | Reply>

/**
 * Replaces global fetch with one that answers from `routes`; anything else
 * fails the test with a 599. Returns the mock to inspect calls.
 */
export function mockFetch(routes: Routes) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost')
    const key = `${init?.method ?? 'GET'} ${url.pathname}`
    const route = routes[key]
    if (!route) {
      return new Response(JSON.stringify({ error: { code: 'unmocked', message: key } }), { status: 599 })
    }
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    const reply = typeof route === 'function' ? await route(body) : route
    const status = reply.status ?? 200
    return new Response(status === 204 ? null : JSON.stringify(reply.body ?? {}), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fn)
  return fn
}
