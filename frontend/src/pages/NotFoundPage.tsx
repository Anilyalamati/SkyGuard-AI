import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <section>
      <h1 className="text-3xl font-semibold text-slate-900">Page not found</h1>
      <p className="mt-3 text-slate-600">The requested page could not be located.</p>
      <Link to="/" className="mt-6 inline-block font-medium text-sky-700 underline">
        Return home
      </Link>
    </section>
  )
}
