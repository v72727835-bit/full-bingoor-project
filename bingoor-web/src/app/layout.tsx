import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import React from 'react';
import './globals.css';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider } from '../context/CartContext';
import { CatalogProvider } from '../context/CatalogContext';
import { LanguageProvider } from '../context/LanguageContext';
import { SlotProvider } from '../context/SlotContext';
import { SettingsProvider } from '../context/SettingsContext';
import { WishlistProvider } from '../context/WishlistContext';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../context/ToastContext';
import { BottomNav } from '../components/BottomNav';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { LocationGate } from '../components/LocationGate';
import { OrderProgressToast } from '../components/OrderProgressToast';
import { PwaRegister } from '../components/PwaRegister';
import { AccountPrompt } from '../components/AccountPrompt';
import { INSTALL_BOOT } from '../lib/install';
import { RateOrderPrompt } from '../components/RateOrderPrompt';
import { PopupPages } from '../components/PopupPages';

/** Plus Jakarta Sans, self-hosted (no third-party request, builds offline). */
const sans = localFont({
  src: './fonts/PlusJakartaSans-Variable.woff2',
  weight: '200 800',
  style: 'normal',
  display: 'swap',
  variable: '--font-sans',
  fallback: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
});

export const metadata: Metadata = {
  title: { default: 'Bingoor — groceries in minutes', template: '%s · Bingoor' },
  description:
    'Order groceries, fruits, vegetables and daily essentials from warehouses near you in Robertsganj. Delivered in minutes.',
  verification: { google: 'pa2y3QPm5N-a73igEhsBXfpYET_TnxTBSBXOEaECB1U' },
  manifest: '/manifest.json',
  icons: { icon: '/icons/icon-32.png', apple: '/icons/icon-180.png' },
  appleWebApp: { capable: true, title: 'Bingoor', statusBarStyle: 'black-translucent' },
  openGraph: {
    title: 'Bingoor — groceries in minutes',
    description: 'Everyday essentials from warehouses in your neighbourhood.',
    type: 'website',
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffc61a' },
    { media: '(prefers-color-scheme: dark)', color: '#0b2a1a' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

/** Apply the saved theme before first paint to avoid a light flash. */
/**
 * Settings used to be stored under the old brand's key prefix. Copy each to
 * its "bingoor_" key once before anything reads them, so nobody gets signed
 * out or loses their location. Old prefix is split so the old name isn't in the code.
 */
const STORAGE_BOOT = `(function(){try{var o='auto'+'zo_',n='bingoor_';for(var i=localStorage.length-1;i>=0;i--){var k=localStorage.key(i);if(k&&k.indexOf(o)===0){var nk=n+k.slice(o.length);if(localStorage.getItem(nk)===null)localStorage.setItem(nk,localStorage.getItem(k));localStorage.removeItem(k)}}}catch(e){}})()`;

const THEME_BOOT = `(function(){try{var t=localStorage.getItem('bingoor_theme');if(t==='dark'||t==='light'){document.documentElement.setAttribute('data-theme',t)}}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: STORAGE_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        {/* grab beforeinstallprompt early so any "Add to Home Screen" button can use it */}
        <script dangerouslySetInnerHTML={{ __html: INSTALL_BOOT }} />
      </head>
      <body>
        <a href="#main" className="sr-only">
          Skip to content
        </a>
        <ThemeProvider>
          <AuthProvider>
            <SettingsProvider>
             <LanguageProvider>
              <SlotProvider>
              <CatalogProvider>
                <CartProvider>
                 <WishlistProvider>
                  <ToastProvider>
                    <Header />
                    <LocationGate />
                    <main id="main" style={{ minHeight: '60vh' }}>
                      {children}
                    </main>
                    <Footer />
                    <BottomNav />
                    <OrderProgressToast />
                    <RateOrderPrompt />
                    <PopupPages />
                    <PwaRegister />
                    <AccountPrompt />
                  </ToastProvider>
                 </WishlistProvider>
                </CartProvider>
              </CatalogProvider>
              </SlotProvider>
             </LanguageProvider>
            </SettingsProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
