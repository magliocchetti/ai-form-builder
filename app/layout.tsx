import './globals.css';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Bricolage_Grotesque, Hanken_Grotesk, Geist_Mono } from 'next/font/google';

// Distinctive grotesque pairing, loaded at build time via next/font (no runtime
// requests, self-hosted). Each exposes a CSS variable consumed by globals.css.
const display = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-display',
  display: 'swap',
});
const body = Hanken_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
  display: 'swap',
});
const mono = Geist_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata = {
  title: 'PartyPlace — Group events, booked',
  description:
    'Easy reservations for groups, parties & events. Create a form and let guests fill it by hand, by chat, or by document.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        <header className="topbar">
          <div className="container topbar-inner">
            <Link href="/" className="brand" aria-label="PartyPlace home">
              <span className="brand-mark" aria-hidden>
                <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path
                    d="M12 3.2l1.9 4.6 4.9.4-3.7 3.2 1.1 4.8L12 13.7 7.7 16.2l1.1-4.8L5.1 8.2l4.9-.4L12 3.2z"
                    fill="currentColor"
                  />
                  <circle cx="4.6" cy="18.4" r="1.15" fill="currentColor" opacity="0.85" />
                  <circle cx="19.4" cy="5.4" r="1" fill="currentColor" opacity="0.85" />
                </svg>
              </span>
              <span className="brand-word">
                PartyPlace
                <small>Group events, booked</small>
              </span>
            </Link>
            <nav className="topbar-nav">
              <Link href="/ops" className="nav-link">Ops</Link>
              <Link href="/forms/new" className="btn btn-primary btn-sm">
                <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
                  <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
                New form
              </Link>
            </nav>
          </div>
        </header>
        <main className="container main">{children}</main>
        <footer className="footer container">
          <span className="footer-dot" aria-hidden />
          <span>
            <strong>PartyPlace</strong> · Easy reservations for groups, parties &amp; events
          </span>
          <span style={{ marginLeft: 'auto' }}>Giovanni Magliocchetti</span>
        </footer>
      </body>
    </html>
  );
}
