import { MessageCircle, Target, Trophy, User, type LucideIcon } from 'lucide-react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { Toaster } from '../components/Toaster'
import { cn } from '../lib/cn'

type Tab = {
  to: string
  label: string
  icon: LucideIcon
  /** Other path prefixes that light this tab. */ also?: string
}

const tabs: Tab[] = [
  { to: '/', label: 'Coach', icon: MessageCircle, also: '/chat' },
  { to: '/goals', label: 'My Goals', icon: Target },
  { to: '/rating', label: 'Rating', icon: Trophy },
  { to: '/profile', label: 'Profile', icon: User, also: '/how-it-works' },
]

/**
 * The signed-in layout: the screen fills the window and scrolls inside <main>,
 * under the floating tab bar. The canvas colour follows the screen.
 */
export function AppShell() {
  const { pathname } = useLocation()
  // Screens not redesigned yet (#57) keep their light canvas.
  const goals = pathname === '/goals'
  // A chat fills the window exactly and scrolls inside; the others grow with their content.
  const chat = pathname.startsWith('/chat/')
  return (
    <div className={cn('relative h-full', goals ? 'bg-onyx' : 'bg-slate-50')}>
      <main className="h-full overflow-y-auto pb-[calc(var(--spacing-nav)+32px+env(safe-area-inset-bottom))]">
        <div className={cn('mx-auto max-w-md', chat ? 'h-full' : 'min-h-full', goals && 'md:max-w-3xl')}>
          <Outlet />
        </div>
      </main>
      <div className="pointer-events-none absolute inset-x-0 bottom-[calc(16px+env(safe-area-inset-bottom))] z-20 mx-auto max-w-md px-gutter *:pointer-events-auto">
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
                  isActive || (t.also && pathname.startsWith(t.also))
                    ? 'bg-lime font-extrabold text-onyx'
                    : 'font-semibold text-white',
                )
              }
            >
              <t.icon aria-hidden="true" size={20} />
              {t.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  )
}
