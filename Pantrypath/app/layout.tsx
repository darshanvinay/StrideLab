import type { Metadata } from 'next';
import Script from 'next/script';
import './globals.css';

// Next.js requires metadata to be exported from the layout module.
// oxlint-disable-next-line react/only-export-components
export const metadata: Metadata = {
  title: 'PantryPath — A little pantry inspiration',
  description: 'A few simple questions. A dinner made from what you already have.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        {children}
        <Script src="/theme-init.js" strategy="beforeInteractive" />
      </body>
    </html>
  );
}
