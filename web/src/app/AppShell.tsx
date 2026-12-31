import { MessageCircle, Target, Trophy, User, type LucideIcon } from 'lucide-react'
import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { NavLink, Outlet, useLocation, useNavigationType } from 'react-router'
import { useFriends } from '../api/hooks/friends'
import { useGoalRequests } from '../api/hooks/sharedGoals'
import { Toaster } from '../components/Toaster'
import { cn } from '../lib/cn'
import { CheckIns } from './CheckIns'
import { useToast } from '../lib/toast'
import { t, useLang, type Key } from '../lib/i18n'

type Tab = {
  to: string
  label: Key
  icon: LucideIcon
  /** Other path prefixes that light this tab. */ also?: string[]
}

const tabs: Tab[] = [
  { to: '/', label: 'Coach', icon: MessageCircle, also: ['/chat'] },
  { to: '/goals', label: 'My Goals', icon: Target },
  { to: '/rating', label: 'Rating', icon: Trophy },
  { to: '/profile', label: 'Profile', icon: User, also: ['/how-it-works', '/friends', '/add/'] },
]

const lights = (t: Tab, pathname: string) =>
  (t.to === '/' ? pathname === '/' : pathname.startsWith(t.to)) || !!t.also?.some((p) => pathname.startsWith(p))

/**
 * The signed-in layout: the screen fills the window and scrolls inside <main>,
 * under the floating tab bar. Each screen brings its canvas (components/Screen).
 */
export function AppShell() {
  useLang()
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
  const lit = tabs.findIndex((t) => lights(t, pathname))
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
      <CheckIns />
      <div
        style={{ viewTransitionName: 'tab-bar' }}
        className="pointer-events-none absolute inset-x-0 bottom-[calc(16px+env(safe-area-inset-bottom))] z-20 mx-auto max-w-md px-gutter *:pointer-events-auto"
      >
        <Toaster />
        <nav
          aria-label={t('Main')}
          className="relative grid h-nav grid-cols-4 rounded-full bg-onyx p-1.5 outline-1 -outline-offset-1 outline-white/32"
        >
          {/* One marker for all tabs: it slides to the new one. */}
          {lit >= 0 ? (
            <span
              aria-hidden="true"
              data-testid="tab-marker"
              style={{ transform: `translateX(${lit * 100}%)` }}
              className="absolute inset-y-1.5 left-1.5 w-[calc((100%-12px)/4)] rounded-full bg-lime transition-transform duration-250 ease-out"
            />
          ) : null}
          {tabs.map((tab, i) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.to === '/'}
              className={cn(
                'relative flex flex-col items-center justify-center gap-1 rounded-full text-label transition',
                i === lit ? 'font-extrabold text-onyx' : 'font-semibold text-white',
              )}
            >
              <span className="relative">
                <tab.icon aria-hidden="true" size={20} />
                {waiting[tab.to] ? (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1.5 size-3 rounded-full border-2 border-onyx bg-aqua"
                  />
                ) : null}
              </span>
              {t(tab.label)}
              {waiting[tab.to] ? <span className="sr-only">{t(', {n} to answer', { n: waiting[tab.to] })}</span> : null}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  )
}
