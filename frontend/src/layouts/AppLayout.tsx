import { ShieldCheck } from 'lucide-react'
import { Link, Outlet } from 'react-router-dom'

export function AppLayout() {
  return (
    <div className="min-h-dvh">
      <a className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-white focus:p-3" href="#main-content">
        Skip to content
      </a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center px-5 py-4 sm:px-8">
          <Link className="flex items-center gap-2.5 font-semibold tracking-tight text-slate-900" to="/">
            <ShieldCheck className="size-7 text-sky-600" aria-hidden="true" />
            SkyGuard AI
          </Link>
        </div>
      </header>
      <main id="main-content" className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
        <Outlet />
      </main>
    </div>
  )
}
