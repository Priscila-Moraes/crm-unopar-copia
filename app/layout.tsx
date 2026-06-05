import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { ServiceWorkerRegister } from '@/components/pwa/ServiceWorkerRegister'
import { InstallBanner } from '@/components/pwa/InstallBanner'
import { BrandingProvider } from '@/context/BrandingContext'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })

export const metadata: Metadata = {
  title: 'CRM Unopar',
  description: 'CRM de captação, WhatsApp e IA para matrículas UNOPAR',
  icons: {
    icon: [
      { url: '/favicon-unopar.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/unopar-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/icons/unopar-180.png', sizes: '180x180', type: 'image/png' }],
  },
}

/**
 * Componente React `RootLayout`.
 *
 * @param {{ children: ReactNode; }} {
  children,
} - Parâmetro `{
  children,
}`.
 * @returns {Element} Retorna um valor do tipo `Element`.
 */
export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="pt-BR" className="dark" suppressHydrationWarning>
      <body className={`${inter.variable} font-sans antialiased bg-[var(--color-bg)] text-[var(--color-text-primary)]`}>
        <BrandingProvider>
          <ServiceWorkerRegister />
          <InstallBanner />
          {children}
        </BrandingProvider>
      </body>
    </html>
  )
}
