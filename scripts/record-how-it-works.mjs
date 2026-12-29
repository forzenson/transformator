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
  id: 'u-me', display_name: 'Alex', username: 'alex', email: 'alex@example.com', avatar_url: '', custom_avatar: false,
  country: 'Ukraine', city: 'Kyiv', about: 'Runs a little, wants to run more.', height_cm: 180, weight_kg: 82,
  age: 31, sex: 'male', goal_visibility: 'everyone', garmin: { connected: true, last4: '7Q2x', set_at: now, rejected: false },
  apple: { connected: false, set_at: null, last_data_at: null },
}
const steps = ['Run 3 km easy, three times this week.', 'Add 1 km to the long run every weekend.', 'Do a 10 km test run in the last week.']
let goals = [
  goal('g-read', 'Read 3 books by March 1', 'Learning', 30, [], 'active', 'Finish three books I keep postponing.'),
  goal('g-talk', 'Give a talk at a local meetup', 'Career', 70, [], 'done', 'Share what I learned this year.'),
  goal('g-water', 'Drink 2 L of water a day for 2 weeks', 'Health', 15, [], 'done', 'A simple habit to feel better.'),
]
function goal(id, title, category, points, st, status, description) {
  return { id, title, category, points, visibility: 'everyone', steps: st, status, description, target_date: '2027-03-01', completed_at: status === 'done' ? now : null,
    steps_done: st.map(() => false), points_each: points, bonus: false, me_done: false, partner_done: false, owner: true, partner: null, check_in_until: null, expired: false,
    from_chat: true, created_at: now, updated_at: now, ...(status === 'done' ? { proof: { text: 'Tracked it in my notes every day.', has_photo: false } } : {}) }
}
let convs = []
let msgs = {}
const others = [
  { id: 'u-maria', display_name: 'Maria', avatar_url: '', rank: 1, points: 230, completed: 4, active: 2 },
  { id: 'u-oleh', display_name: 'Oleh', avatar_url: '', rank: 3, points: 45, completed: 1, active: 1 },
]
const mariaCard = { participant: others[0], relation: 'friend', achievements: [
  { id: 'a1', title: 'Swim 1 km without stopping by February 1', category: 'Sport', points: 50, visibility: 'everyone', bonus: false, partner: null, join: 'open', status: 'active', target_date: '2027-02-01', completed_at: null, reactions: { up: 2, poop: 0, mine: '' }, proof: null },
  { id: 'a2', title: 'Run a half marathon', category: 'Sport', points: 80, visibility: 'everyone', bonus: false, partner: null, join: '', status: 'done', target_date: '2026-12-20', completed_at: '2026-12-19T10:00:00Z', reactions: { up: 5, poop: 1, mine: '' }, proof: { text: 'Finished in 2:05 at the city race.', has_photo: false } },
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
    let reply, created = [], proposal = false
    if (/yes/i.test(text)) {
      const g = goal('g-run', 'Run 10 km without stopping by March 1', 'Sport', 45, steps, 'active', 'Build up from 5 km runs to a steady 10 km.')
      goals = [g, ...goals]; created = [g]
      reply = 'Done! It is in My Goals. Good luck with the first run 💪'
    } else {
      proposal = true
      convs[0].title = 'Run 10 km by March'
      reply = 'Your Garmin shows runs of 4–5 km, so 10 km by March 1 is realistic.\n\n**Run 10 km without stopping by March 1**, 45 points.\n\n1. Run 3 km easy, three times this week.\n2. Add 1 km to the long run every weekend.\n3. Do a 10 km test run in the last week.\n\nShall I create it?'
    }
    const a = { id: 'm' + Math.random(), role: 'assistant', content: reply, proposal, created_at: now }
    msgs[mm[1]].push(u, a)
    await new Promise((r) => setTimeout(r, 1400))
    return json(route, { messages: [u, a], created_goals: created })
  }
  if (p === '/api/goal-requests') return json(route, { requests: [] })
  if (p === '/api/friends') return json(route, { friends: [], incoming: [], outgoing: [], blocked: [] })
  if (p === '/api/me/apple') return json(route, { days: [] })
  if (p === '/api/goals/a1/join') { mariaCard.achievements[0].join = 'asked'; return route.fulfill({ status: 204 }) }
  if (p === '/api/goals' && m === 'GET') return json(route, { goals })
  if (p === '/api/categories') return json(route, { categories: [...new Set(goals.map((g) => g.category))] })
  const gm = p.match(/^\/api\/goals\/([\w-]+)(\/complete)?$/)
  if (gm && gm[2] && m === 'POST') {
    goals = goals.map((g) => (g.id === gm[1] ? { ...g, status: 'done', completed_at: now, proof: { text: 'Ran 10.2 km in 58 minutes!', has_photo: false } } : g))
    await new Promise((r) => setTimeout(r, 700))
    return json(route, goals.find((g) => g.id === gm[1]))
  }
  if (gm && m === 'PATCH') {
    const { tick } = JSON.parse(req.postData())
    goals = goals.map((g) => (g.id === gm[1] ? { ...g, steps_done: g.steps_done.map((d, i) => (i === tick.step - 1 ? tick.done : d)) } : g))
  }
  if (gm && (m === 'GET' || m === 'PATCH')) return json(route, goals.find((g) => g.id === gm[1]))
  if (p === '/api/rating') {
    const mine = { id: me.id, display_name: me.display_name, avatar_url: '', rank: 2, points: myPoints(), completed: goals.filter((g) => g.status === 'done').length, active: goals.filter((g) => g.status === 'active').length }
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
      Object.assign(el.style, { position: 'fixed', left: '16px', right: '16px', bottom: '100px', zIndex: 9999, padding: '14px 18px', borderRadius: '24px',
        background: '#0a100d', color: 'white', outline: '1.5px solid #beee62', font: "700 17px/1.35 'Manrope Variable', sans-serif", textAlign: 'center', transition: 'opacity .25s', pointerEvents: 'none' })
      document.body.appendChild(el)
    }
    // In a chat the caption stands above the message field.
    el.style.bottom = location.pathname.startsWith('/chat/') ? '176px' : '100px'
    el.style.opacity = t ? '1' : '0'; if (t) el.textContent = t
  }, text)
}
/** A full-screen card between scenes: a title and short lines. */
async function slide(title, lines, [bg, ink], ms) {
  await caption('')
  await page.evaluate(({ title, lines, bg, ink }) => {
    const el = document.createElement('div'); el.id = 'demo-slide'
    Object.assign(el.style, { position: 'fixed', inset: '0', zIndex: 10000, background: bg, color: ink, padding: '0 28px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '18px', opacity: 0, transition: 'opacity .25s' })
    const h = document.createElement('div'); h.textContent = title
    Object.assign(h.style, { font: "400 60px/.95 Staatliches, sans-serif", marginBottom: '12px' })
    el.append(h, ...lines.map((t) => {
      const [big, small] = Array.isArray(t) ? t : [null, t]
      const p = document.createElement('div')
      Object.assign(p.style, { font: "700 20px/1.35 'Manrope Variable', sans-serif", display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '20px', borderTop: `1.5px solid ${ink}`, paddingTop: '14px' })
      if (big) { const b = document.createElement('span'); b.textContent = big; Object.assign(b.style, { font: "400 34px/1 Staatliches, sans-serif", whiteSpace: 'nowrap' }); p.append(b) }
      p.append(Object.assign(document.createElement('span'), { textContent: small })); return p
    }))
    document.body.appendChild(el); requestAnimationFrame(() => (el.style.opacity = 1))
  }, { title, lines, bg, ink })
  await wait(ms)
  await page.evaluate(() => { const el = document.getElementById('demo-slide'); el.style.opacity = 0; setTimeout(() => el.remove(), 260) })
  await wait(300)
}
const tap = async (loc) => { await loc.scrollIntoViewIfNeeded(); await wait(350); await loc.click() }
const typeIn = async (loc, text) => { await loc.click(); await loc.pressSequentially(text, { delay: 40 }) }
const tab = (name) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name })
const LIME = ['#beee62', '#0a100d'], TEAL = ['#026c7c', '#ffffff'], ONYX = ['#0a100d', '#ffffff']

await page.addInitScript(() => localStorage.setItem('transformator.token', 'demo'))
await page.goto(BASE + '/')
await tab('Coach').waitFor()
await slide('Real goals. Real points.', ['Set goals with an AI coach', 'Finish them and prove it', 'Climb the Rating'], LIME, 3200)
await caption('The Coach is where every goal starts')
await wait(1800)
await tap(page.getByRole('button', { name: 'New chat' }).first())
await page.getByLabel('Message').waitFor()
await caption('Say what you want, in any language')
await typeIn(page.getByLabel('Message'), 'I want to run 10 km by March')
await page.keyboard.press('Enter')
await caption('It checks that the goal is realistic for you…')
await page.getByText('Shall I create it?').waitFor()
await wait(2600)
await caption('…and proposes points and first steps')
await wait(2600)
await caption('Nothing is created until you say yes')
await wait(900)
await tap(page.getByRole('button', { name: 'Yes, create goal' }))
await caption('')
await page.getByTestId('created-goal').waitFor()
await wait(2400)
await slide('What earns points', [['10–100', 'the harder, the more'], ['×1.5', 'each, when two do it together'], ['0', 'without a proof']], TEAL, 5200)
await tap(tab('My Goals'))
await caption('My Goals: progress and points at a glance')
await wait(2600)
await tap(page.getByRole('link', { name: 'Run 10 km without stopping by March 1' }))
await caption('Tick the steps as you go')
await tap(page.getByRole('checkbox', { name: 'Step 1 done' }).locator('..'))
await wait(1300)
await tap(page.getByRole('button', { name: 'Mark as done' }))
await caption('')
await typeIn(page.getByLabel('How did you do it?'), 'Ran 10.2 km in 58 minutes!')
await wait(900)
await tap(page.getByRole('button', { name: 'Mark as done' }).last())
await page.getByTestId('proof').waitFor()
await caption('Points are yours once you add a short proof')
await wait(2600)
await slide('Ranks', [['Newbie', '0–99'], ['Cool Guy', '100–199'], ['Pro', '200–299'], ['Expert', '300+']], ONYX, 4600)
await tap(tab('Rating'))
await caption('45 more points: that makes you a Cool Guy')
await wait(3000)
await tap(page.getByText('Maria').first())
await caption('Cheer for others, or doubt them')
await tap(page.getByRole('button', { name: /^Big up/ }).first())
await wait(1600)
await caption('Or ask to do a goal together')
await tap(page.getByRole('button', { name: /together$/ }).first())
await wait(2400)
await tap(tab('Profile'))
await caption('Your Profile shows how far the next rank is')
await wait(2800)
await slide('Your turn', ['Tell the Coach about your first goal'], LIME, 2800)
await ctx.close()
await browser.close()
console.log('recorded')
