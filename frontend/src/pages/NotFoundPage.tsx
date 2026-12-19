import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <section className="content">
      <p>The requested page could not be located.</p>
      <Link to="/" className="drill underline">
        Return home
      </Link>
    </section>
  )
}
