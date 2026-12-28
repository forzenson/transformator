import { MessageCircle, Target, Trophy, User, type LucideIcon } from 'lucide-react'
import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { NavLink, Outlet, useLocation, useNavigationType } from 'react-router'
import { useFriends } from '../api/hooks/friends'
import { useGoalRequests } from '../api/hooks/sharedGoals'
import { Toaster } from '../components/Toaster'
import { cn } from '../lib/cn'
import { useToast } from '../lib/toast'

type Tab = {
  to: string
  label: string
  icon: LucideIcon
  /** Other path prefixes that light this tab. */ also?: string[]
}

const tabs: Tab[] = [
  { to: '/', label: 'Coach', icon: MessageCircle, also: ['/chat'] },
  { to: '/goals', label: 'My Goals', icon: Target },
  { to: '/rating', label: 'Rating', icon: Trophy },
  { to: '/profile', label: 'Profile', icon: User, also: ['/how-it-works', '/friends', '/add/'] },
]

/**
 * The signed-in layout: the screen fills the window and scrolls inside <main>,
 * under the floating tab bar. Each screen brings its canvas (components/Screen).
 */
export function AppShell() {
  const { pathname, key } = useLocation()
  const back = useNavigationType() === 'POP'
  const toast = useToast()
  const main = useRef<HTMLElement>(null)
  const places = useRef(new Map<string, number>())
  // A new screen starts at its top; going back returns to where one was.
  const at = useRef({ pathname, key })
  useLayoutEffect(() => {
    const moved = at.current.pathname !== pathname
    at.current = { pathname, key }
    if (!main.current) return
    if (moved) main.current.scrollTop = (back && places.current.get(key)) || 0
    // The same screen under a new address (a filter): it stays where it is.
    else places.current.set(key, main.current.scrollTop)
  }, [pathname, key, back])
  // What waits for an answer, by tab.
  const waiting: Record<string, number> = {
    '/goals': useGoalRequests().data?.filter((q) => q.incoming).length ?? 0,
    '/profile': useFriends().data?.incoming.length ?? 0,
  }
  return (
    // A toast makes the bar taller: screens keep clear of both.
    <div className="relative h-full" style={{ '--toast': toast ? '64px' : '0px' } as CSSProperties}>
      <main
        ref={main}
        onScroll={(e) => e.target === e.currentTarget && places.current.set(at.current.key, e.currentTarget.scrollTop)}
        className="relative h-full scroll-pb-32 overflow-y-auto"
      >
        <Outlet />
      </main>
      <div
        style={{ viewTransitionName: 'tab-bar' }}
        className="pointer-events-none absolute inset-x-0 bottom-[calc(16px+env(safe-area-inset-bottom))] z-20 mx-auto max-w-md px-gutter *:pointer-events-auto"
      >
        <Toaster />
        <nav
          aria-label="Main"
          className="grid h-nav grid-cols-4 rounded-full bg-onyx p-1.5 outline-1 -outline-offset-1 outline-white/32"
        >
          {tabs.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-1 rounded-full text-label transition',
                  isActive || t.also?.some((p) => pathname.startsWith(p))
                    ? 'bg-lime font-extrabold text-onyx'
                    : 'font-semibold text-white',
                )
              }
            >
              <span className="relative">
                <t.icon aria-hidden="true" size={20} />
                {waiting[t.to] ? (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1.5 size-3 rounded-full border-2 border-onyx bg-aqua"
                  />
                ) : null}
              </span>
              {t.label}
              {waiting[t.to] ? <span className="sr-only">, {waiting[t.to]} to answer</span> : null}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  )
}
