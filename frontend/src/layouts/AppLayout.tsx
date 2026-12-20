import { useEffect, useRef, useState } from 'react'
import { useLayoutEffect } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Activity,
  Bell,
  CloudSun,
  LayoutDashboard,
  Menu,
  Moon,
  PanelLeft,
  RadioTower,
  RefreshCw,
  Sun,
  TriangleAlert,
  X,
} from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useDashboard, type Alert, type Station } from '../hooks/useDashboard'
import { Details } from '../components/Details'
import { NetworkControls } from '../components/Network'

const items = [
  ['Weather', '/', CloudSun],
  ['Overview', '/demo', LayoutDashboard],
  ['Stations', '/stations', RadioTower],
  ['Telemetry', '/telemetry', Activity],
  ['Anomalies', '/anomalies', TriangleAlert],
] as const

export type Workspace = {
  data: NonNullable<ReturnType<typeof useDashboard>['data']>
  inspect: (item: Station | Alert) => void
  chooseCity?: (city: string) => void
  chooseStation?: (station: string) => void
}

export function AppLayout() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('skyguard-bento-theme') === 'dark'
        ? 'dark'
        : 'light'
    } catch {
      return 'light'
    }
  })
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('skyguard-bento-theme', theme)
    } catch {
      // Appearance remains adjustable without writable storage.
    }
  }, [theme])
  const reduced = useReducedMotion()
  const { pathname } = useLocation()
  const [filters, setFilters] = useState({
    city: 'Hyderabad',
    scenario: 'mixed',
    station: '',
  })
  const demo = items.slice(1).some(([, path]) => path === pathname)
  const { data, source, loading, refresh, notice } = useDashboard(
    new URLSearchParams(filters).toString(),
    demo,
  )
  const [collapsed, collapse] = useState(false)
  const [open, showMenu] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const closer = useRef<HTMLButtonElement>(null)
  const title =
    items.find((item) => item[1] === pathname)?.[0] ?? 'Page not found'
  useEffect(() => {
    document.title = title + ' | SkyGuard AI'
    window.scrollTo(0, 0)
  }, [title])
  useEffect(() => {
    if (!open) return
    closer.current?.focus()
    const trigger = opener.current
    return () => trigger?.focus()
  }, [open])
  const [detail, inspect] = useState<Station | Alert | 'alerts' | null>(null)
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 961px)')
    const resetMenu = () => showMenu(false)
    desktop.addEventListener('change', resetMenu)
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') showMenu(false)
    }
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('keydown', close)
      desktop.removeEventListener('change', resetMenu)
    }
  }, [])
  return (
    <div
      className={
        'shell' + (collapsed ? ' compact' : '') + (open ? ' open' : '')
      }
    >
      <AnimatePresence>
        {open && (
          <motion.button
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.22 }}
            className="shade"
            aria-label="Close navigation"
            onClick={() => showMenu(false)}
          />
        )}
      </AnimatePresence>
      <aside id="sidebar">
        <div className="brand">
          <CloudSun size={34} />
          <span>
            SkyGuard <em>AI</em>
          </span>
          <button
            className="mobile"
            ref={closer}
            aria-label="Close menu"
            onClick={() => showMenu(false)}
          >
            <X />
          </button>
        </div>
        <nav aria-label="Workspace">
          {items.map(([label, path, Icon]) => (
            <NavLink
              key={path}
              title={path === '/' ? label : 'Demo · ' + label}
              to={path}
              onClick={() => showMenu(false)}
            >
              {pathname === path && (
                <motion.i layoutId="selected" transition={{ duration: 0.22 }} />
              )}
              <Icon />
              <span>{label}</span>
              {demo && path === '/anomalies' && !!data?.summary.anomalies && (
                <b>{data.summary.anomalies}</b>
              )}
            </NavLink>
          ))}
        </nav>
        <button
          className="collapse"
          aria-expanded={!collapsed}
          onClick={() => collapse(!collapsed)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <PanelLeft />
          <span>Collapse sidebar</span>
        </button>
      </aside>
      <main inert={open}>
        <header>
          <button
            className="mobile"
            ref={opener}
            aria-controls="sidebar"
            aria-expanded={open}
            aria-label="Open navigation"
            onClick={() => showMenu(true)}
          >
            <Menu />
          </button>
          <button
            className="desktop-menu"
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
            onClick={() => collapse(!collapsed)}
          >
            <Menu />
          </button>
          <h1>{title}</h1>
          {demo && (
            <div className="source" title={data?.updated_at}>
              <i />
              Demo
            </div>
          )}
          <button
            className="theme-toggle"
            aria-label={
              theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
            }
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            <motion.span
              key={theme}
              initial={
                reduced ? false : { opacity: 0, rotate: -45, scale: 0.75 }
              }
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 300, damping: 22 }}
            >
              {theme === 'dark' ? <Sun /> : <Moon />}
            </motion.span>
          </button>
          {demo && (
            <>
              <button
                aria-label="Refresh dashboard"
                disabled={loading}
                onClick={() => refresh(true)}
              >
                <RefreshCw className={loading ? 'spin' : ''} />
              </button>
              <button
                disabled={!data}
                aria-label="Notifications"
                onClick={() => inspect('alerts')}
              >
                <Bell />
                {!!data?.alerts.length && <i />}
              </button>
            </>
          )}
        </header>
        {demo && data && (
          <NetworkControls data={data} filters={filters} update={setFilters} />
        )}
        {demo && data && source !== 'Connected' && (
          <div className="offline" role="status">
            <span>
              {source === 'Demo snapshot'
                ? 'API unavailable. Using demo data.'
                : 'Connection lost. Showing the last update.'}{' '}
              Automatic retry every 10 seconds.
            </span>
            <button disabled={loading} onClick={() => refresh(true)}>
              {loading ? 'Connecting...' : 'Retry now'}
            </button>
          </div>
        )}
        {!demo ? (
          <Outlet />
        ) : data ? (
          <motion.div
            key={pathname}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: 'easeOut' }}
          >
            <Outlet
              context={{
                data,
                inspect,
                chooseStation: (station: string) =>
                  setFilters({ ...filters, station }),
                chooseCity: (city: string) =>
                  setFilters({ ...filters, city, station: '' }),
              }}
            />
          </motion.div>
        ) : (
          <div
            className="content skeleton"
            role="status"
            aria-label="Loading station data"
          >
            {pathname === '/demo' && <div className="placeholder banner" />}
            <div className={pathname === '/demo' ? 'pair' : 'single'}>
              <div className="placeholder">
                <i />
                <i />
                <i />
                <i />
              </div>
              {pathname === '/demo' && (
                <div className="placeholder">
                  <i />
                  <i />
                  <i />
                  <i />
                </div>
              )}
            </div>
            <div className="placeholder">
              <i />
              <i />
              <i />
            </div>
          </div>
        )}
        <AnimatePresence>
          {demo && notice && (
            <motion.div
              key={notice}
              role="status"
              className="toast"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: reduced ? 0 : 0.18 }}
            >
              {notice}
            </motion.div>
          )}
        </AnimatePresence>
      </main>
      {demo && data && (
        <Details
          chooseStation={(station) => setFilters({ ...filters, station })}
          detail={detail}
          data={data}
          close={() => inspect(null)}
          inspect={inspect}
        />
      )}
    </div>
  )
}
