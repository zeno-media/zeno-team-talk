import type { Metadata } from 'next'
import Link from 'next/link'
import { AuthPage } from '@/components/auth-page'
import { safePath } from '@/lib/auth-check'
import { LoginForm } from './login-form'

export const metadata: Metadata = { title: 'Sign in' }

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const next = safePath((await searchParams).next)
  return (
    <AuthPage
      title="Welcome back"
      intro="Sign in to make an episode or hear your old ones."
      footer={
        <>
          New here?{' '}
          <Link href={`/signup?next=${encodeURIComponent(next)}`} className="link">
            Create an account
          </Link>
        </>
      }
    >
      <LoginForm next={next} />
    </AuthPage>
  )
}
