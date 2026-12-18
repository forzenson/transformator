// Records the How it works video against the built web app (vite preview on
// :4173) with every /api call answered here, so the story is the same each run.
// Run: npm i -D playwright in a scratch folder, `npx vite preview` in web/, then
// node record-how-it-works.mjs <out-dir>; convert the .webm with ffmpeg (docs/screens.md).
import { chromium } from 'playwright'

const BASE = 'http://localhost:4173'
const OUT = process.argv[2]
const W = 390, H = 844
const now = '2027-01-10T09:00:00Z'

const me = {
  id: 'u-me', display_name: 'Alex', email: 'alex@example.com', avatar_url: '', custom_avatar: false,
  country: 'Ukraine', city: 'Kyiv', about: 'Runs a little, wants to run more.', height_cm: 180, weight_kg: 82,
  age: 31, sex: 'male', goals_public: true, garmin: { connected: true, last4: '7Q2x', set_at: now, rejected: false },
}
const steps = ['Run 3 km easy, three times this week.', 'Add 1 km to the long run every weekend.', 'Do a 10 km test run in the last week.']
let goals = [
  goal('g-read', 'Read 3 books by March 1', 'Learning', 30, [], 'active', 'Finish three books I keep postponing.'),
  goal('g-water', 'Drink 2 L of water a day for 2 weeks', 'Health', 15, [], 'done', 'A simple habit to feel better.'),
]
function goal(id, title, category, points, st, status, description) {
  return { id, title, category, points, steps: st, status, description, target_date: '2027-03-01', completed_at: status === 'done' ? now : null,
    from_chat: true, created_at: now, updated_at: now, ...(status === 'done' ? { proof: { text: 'Tracked it in my notes every day.', has_photo: false } } : {}) }
}
let convs = []
let msgs = {}
const others = [
  { id: 'u-maria', display_name: 'Maria', avatar_url: '', goals_private: false, rank: 1, points: 140, completed: 3, active: 2 },
  { id: 'u-oleh', display_name: 'Oleh', avatar_url: '', goals_private: false, rank: 3, points: 45, completed: 1, active: 1 },
]
const mariaCard = { participant: others[0], achievements: [
  { id: 'a1', title: 'Swim 1 km without stopping by February 1', category: 'Sport', points: 50, status: 'active', target_date: '2027-02-01', completed_at: null, reactions: { up: 2, poop: 0, mine: '' }, proof: null },
  { id: 'a2', title: 'Run a half marathon', category: 'Sport', points: 80, status: 'done', target_date: '2026-12-20', completed_at: '2026-12-19T10:00:00Z', reactions: { up: 5, poop: 1, mine: '' }, proof: { text: 'Finished in 2:05 at the city race.', has_photo: false } },
] }
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const myPoints = () => goals.filter((g) => g.status === 'done').reduce((s, g) => s + g.points, 0)

async function api(route) {
  const req = route.request(), url = new URL(req.url()), p = url.pathname, m = req.method()
  if (p === '/api/config') return json(route, { google_client_id: '', dev_login_enabled: false })
  if (p === '/api/auth/login') return json(route, { token: 'demo', user: me })
  if (p === '/api/me' && m === 'GET') return json(route, me)
  if (p === '/api/me/garmin/activity') return json(route, { from: '2026-12-13', to: '2027-01-10', activities: [{ activityType: 'running', distance: 5000 }, { activityType: 'running', distance: 4000 }], daily_steps: [{ totalSteps: 9000 }] })
  if (p === '/api/conversations' && m === 'GET') return json(route, { conversations: convs })
  if (p === '/api/conversations' && m === 'POST') { const c = { id: 'c1', title: '', created_at: now }; convs = [c]; msgs.c1 = []; return json(route, c, 201) }
  const mm = p.match(/^\/api\/conversations\/(\w+)\/messages$/)
  if (mm && m === 'GET') return json(route, { messages: msgs[mm[1]] ?? [] })
  if (mm && m === 'POST') {
    const text = JSON.parse(req.postData()).content
    const u = { id: 'm' + Math.random(), role: 'user', content: text, created_at: now }
    let reply, created = []
    if (/yes/i.test(text)) {
      const g = goal('g-run', 'Run 10 km without stopping by March 1', 'Sport', 45, steps, 'active', 'Build up from 5 km runs to a steady 10 km.')
      goals = [g, ...goals]; created = [g]
      reply = 'Done! It is in My Goals. Good luck with the first run 💪'
    } else {
      convs[0].title = 'Run 10 km by March'
      reply = 'Your Garmin shows runs of 4–5 km, so 10 km by March 1 is realistic.\n\nHere is the goal: "Run 10 km without stopping by March 1" — 45 points.\nStep 1: Run 3 km easy, three times this week.\nStep 2: Add 1 km to the long run every weekend.\nStep 3: Do a 10 km test run in the last week.\n\nShall I create it?'
    }
    const a = { id: 'm' + Math.random(), role: 'assistant', content: reply, created_at: now }
    msgs[mm[1]].push(u, a)
    await new Promise((r) => setTimeout(r, 1400))
    return json(route, { messages: [u, a], created_goals: created })
  }
  if (p === '/api/goals' && m === 'GET') return json(route, { goals })
  if (p === '/api/categories') return json(route, { categories: [...new Set(goals.map((g) => g.category))] })
  const gm = p.match(/^\/api\/goals\/([\w-]+)(\/complete)?$/)
  if (gm && gm[2] && m === 'POST') {
    goals = goals.map((g) => (g.id === gm[1] ? { ...g, status: 'done', completed_at: now, proof: { text: 'Ran 10.2 km in 58 minutes this morning!', has_photo: false } } : g))
    await new Promise((r) => setTimeout(r, 700))
    return json(route, goals.find((g) => g.id === gm[1]))
  }
  if (gm && m === 'GET') return json(route, goals.find((g) => g.id === gm[1]))
  if (p === '/api/rating') {
    const mine = { id: me.id, display_name: me.display_name, avatar_url: '', goals_private: false, rank: 2, points: myPoints(), completed: goals.filter((g) => g.status === 'done').length, active: goals.filter((g) => g.status === 'active').length }
    return json(route, { participants: [others[0], mine, others[1]].sort((a, b) => b.points - a.points).map((x, i) => ({ ...x, rank: i + 1 })) })
  }
  if (p === '/api/rating/u-maria') return json(route, mariaCard)
  const rm = p.match(/^\/api\/achievements\/(\w+)\/reaction$/)
  if (rm) { const a = mariaCard.achievements.find((x) => x.id === rm[1]); a.reactions = { ...a.reactions, up: a.reactions.up + 1, mine: 'up' }; return json(route, a.reactions) }
  return json(route, { error: { code: 'not_found', message: p } }, 404)
}

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, recordVideo: { dir: OUT, size: { width: W, height: H } }, serviceWorkers: 'block' })
await ctx.route('**/api/**', api)
const page = await ctx.newPage()
const wait = (ms) => page.waitForTimeout(ms)
async function caption(text) {
  await page.evaluate((t) => {
    let el = document.getElementById('demo-caption')
    if (!el) {
      el = document.createElement('div'); el.id = 'demo-caption'
      Object.assign(el.style, { position: 'fixed', left: '12px', right: '12px', bottom: '78px', zIndex: 9999, padding: '12px 14px', borderRadius: '16px',
        background: 'rgba(15,23,42,.88)', color: 'white', font: '600 16px/1.35 system-ui, sans-serif', textAlign: 'center', transition: 'opacity .3s', pointerEvents: 'none' })
      document.body.appendChild(el)
    }
    el.style.opacity = t ? '1' : '0'; if (t) el.textContent = t
  }, text)
}
const tap = async (loc) => { await loc.scrollIntoViewIfNeeded(); await wait(350); await loc.click() }
const typeIn = async (loc, text) => { await loc.click(); await loc.pressSequentially(text, { delay: 45 }) }

await page.goto(BASE + '/sign-in')
await page.getByLabel('Email', { exact: true }).waitFor()
await caption('TRANSFORMATOR: set real goals with an AI coach and climb the Rating')
await wait(2600)
await caption('Sign in with Google or with any email and password')
await typeIn(page.getByLabel('Email', { exact: true }), 'alex@example.com')
await typeIn(page.getByLabel('Password', { exact: true }), 'mypassword')
await wait(500)
await tap(page.getByRole('button', { name: 'Sign in' }))
await page.getByRole('navigation', { name: 'Main' }).waitFor()
await caption('Coach is where you talk about what you want to achieve')
await wait(2200)
await tap(page.getByRole('button', { name: 'New chat' }).first())
await page.getByLabel('Message').waitFor()
await caption('Say it in your own words, in any language')
await typeIn(page.getByLabel('Message'), 'I want to run 10 km by March')
await page.keyboard.press('Enter')
await caption('The coach checks it is realistic, sets points and first steps…')
await page.getByText('Shall I create it?').waitFor()
await wait(4200)
await caption('…and asks before creating anything')
await typeIn(page.getByLabel('Message'), 'Yes')
await page.keyboard.press('Enter')
await page.getByTestId('created-goal').waitFor()
await caption('Say yes, and the achievement is created')
await wait(3000)
await tap(page.getByRole('link', { name: /My Goals/ }))
await caption('My Goals: filter by status and by category')
await wait(3000)
await tap(page.getByText('Run 10 km without stopping by March 1').first())
await caption('Each goal has its points and the coach’s first steps')
await wait(3200)
await tap(page.getByRole('button', { name: 'Mark as done' }))
await caption('Finished? Mark it done with a short proof: text, and a photo if you like')
await typeIn(page.getByLabel('How did you do it?'), 'Ran 10.2 km in 58 minutes this morning!')
await wait(600)
await tap(page.getByRole('button', { name: 'Mark as done' }).last())
await page.getByTestId('proof').waitFor()
await caption('Done goals can’t be changed: the points are yours')
await wait(2600)
await tap(page.getByRole('link', { name: /Rating/ }))
await caption('The Rating ranks everyone by the points of done goals')
await wait(3000)
await tap(page.getByText('Maria').first())
await caption('Open a card to see goals in progress and achievements with their proof')
await wait(3000)
await tap(page.getByRole('button', { name: /^Big up/ }).first())
await caption('Cheer with 👍, or doubt with 💩')
await wait(2600)
await tap(page.getByRole('link', { name: /Profile/ }))
await caption('Your Profile and Garmin tell the coach where you start from')
await wait(3000)
await page.mouse.wheel(0, 500)
await wait(1500)
await page.mouse.wheel(0, -500)
await caption('That’s it. Talk to the Coach and start your first goal!')
await wait(3200)
await ctx.close()
await browser.close()
console.log('recorded')
