import { Logo } from '@/components/site'

export function AuthPage({ title, intro, children, footer }: { title: string; intro: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <>
      <div className="mx-auto w-full max-w-6xl px-4 py-4 sm:px-6">
        <Logo />
      </div>
      <main className="mx-auto w-full max-w-md flex-1 px-4 pb-20 pt-8 sm:pt-14">
        <h1 className="varsity text-4xl sm:text-5xl">{title}</h1>
        <p className="mt-3 text-lg">{intro}</p>
        <div className="mt-7 rounded-lg bg-paper p-6 ring-2 ring-line">{children}</div>
        <p className="mt-6">{footer}</p>
      </main>
      <div className="stripe" />
      <div className="floor h-20" />
    </>
  )
}
