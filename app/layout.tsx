import type { Metadata, Viewport } from 'next'
import { Barlow, Doto, Graduate } from 'next/font/google'
import { publicEnv } from '@/lib/env'
import './globals.css'

const body = Barlow({ variable: '--font-body', subsets: ['latin', 'latin-ext'], weight: ['400', '500', '700'] })
const varsity = Graduate({ variable: '--font-varsity-face', subsets: ['latin'], weight: '400' })
const led = Doto({ variable: '--font-led-face', subsets: ['latin'], weight: '900' })

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.siteUrl()),
  title: { default: 'Zeno Team Talk: a five-minute podcast about your teams', template: '%s · Zeno Team Talk' },
  description: 'Pick your teams from any league and get your own five-minute podcast: results, news and what’s next.',
}

export const viewport: Viewport = { themeColor: '#0f5a3a' }

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${body.variable} ${varsity.variable} ${led.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  )
}
