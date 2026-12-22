import Link from 'next/link'
import { Logo } from '@/components/site'

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-4 sm:px-6">
      <Logo />
      <h1 className="varsity mt-20 text-5xl">Out of bounds</h1>
      <p className="mt-4 text-lg">There’s no page here.</p>
      <Link href="/" className="btn-primary mt-6">
        Back to the wall
      </Link>
    </main>
  )
}
