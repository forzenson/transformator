import { NavLink, Outlet, useLocation } from 'react-router'
import { Toaster } from '../components/Toaster'
import { cn } from '../lib/cn'

type Tab = { to: string; label: string; icon: string; /** Other path prefixes that light this tab. */ also?: string }

const tabs: Tab[] = [
  { to: '/', label: 'Coach', icon: '💬', also: '/chat' },
  { to: '/goals', label: 'My Goals', icon: '🎯' },
  { to: '/rating', label: 'Rating', icon: '🏆' },
  { to: '/profile', label: 'Profile', icon: '👤', also: '/how-it-works' },
]

/**
 * The signed-in layout: the screen on top, a bottom tab bar under it. Screens
 * own their header (PageHeader) and scroll inside <main>.
 */
export function AppShell() {
  const { pathname } = useLocation()
  return (
    <div className="mx-auto flex h-full max-w-md flex-col bg-slate-50 shadow-sm">
      <main className="min-h-0 flex-1 overflow-y-auto">
        <Outlet />
      </main>
      <Toaster />
      <nav aria-label="Main" className="grid grid-cols-4 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.to === '/'}
            className={({ isActive }) =>
              cn(
                'flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium',
                isActive || (t.also && pathname.startsWith(t.also)) ? 'text-brand' : 'text-slate-500',
              )
            }
          >
            <span aria-hidden="true" className="text-lg leading-none">
              {t.icon}
            </span>
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
