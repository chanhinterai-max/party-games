import './globals.css';
import SiteHeader from '@/components/party/SiteHeader';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';

export const metadata = {
  title: 'Party Animal · Bring the Vibe',
  description: 'Party Animal: party games for 2 to 16 players on one screen. Predators, prey and small sips.',
  applicationName: 'Party Animal',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Party Animal',
  },
  openGraph: {
    title: 'Party Animal',
    description: 'Party games for 2 to 16 players on one screen. Predators, prey and small sips.',
    siteName: 'Party Animal',
    type: 'website',
  },
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0b0614' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700;900&family=Noto+Sans+Thai:wght@400;500;700;900&display=swap" rel="stylesheet" />
      </head>
      <body>
        <LanguageProvider>
          <div className="bg-glow" aria-hidden="true" />
          <div className="app">
            <SiteHeader />
            <main>{children}</main>
          </div>
        </LanguageProvider>
      </body>
    </html>
  );
}
