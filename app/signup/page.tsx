import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { AuthPage } from '@/components/auth-page'
import { currentUser } from '@/lib/auth'
import { safePath } from '@/lib/auth-check'
import { SignupForm } from './signup-form'

export const metadata: Metadata = { title: 'Create your account' }

export default async function SignupPage({ searchParams }: PageProps<'/signup'>) {
  const next = safePath((await searchParams).next)
  if (await currentUser()) redirect(next)
  return (
    <AuthPage
      title="Join the team"
      intro="Your account keeps your episodes. The teams you picked are saved."
      footer={
        <>
          Already have an account?{' '}
          <Link href={`/login?next=${encodeURIComponent(next)}`} className="link">
            Sign in
          </Link>
        </>
      }
    >
      <SignupForm next={next} />
    </AuthPage>
  )
}
