import { Link } from 'react-router-dom'
import Logo from '../components/Logo'

export default function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center p-6 text-center">
      <div>
        <Logo className="justify-center" />
        <p className="mt-8 text-6xl font-extrabold text-slate-300 dark:text-white/10">404</p>
        <h1 className="mt-2 text-xl font-bold">This space is empty</h1>
        <p className="mt-1 text-sm muted">The page you were looking for doesn't exist.</p>
        <Link to="/" className="btn btn-primary mt-6">Back to home</Link>
      </div>
    </div>
  )
}
