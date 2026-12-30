import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Nexuzy PMS Cloud',
  description: 'Optional secure communication infrastructure for Nexuzy PMS. Developed by Nexuzy Lab.',
  icons: {
    icon: [
      { url: '/favicon.png', type: 'image/png' },
      { url: '/nexuzy.ico', type: 'image/x-icon' }
    ],
    shortcut: [{ url: '/nexuzy.ico', type: 'image/x-icon' }],
    apple: [{ url: '/favicon.png', type: 'image/png' }]
  }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
