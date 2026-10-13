import type { Metadata } from 'next';
import './globals.css';
import ThemePersistence from '../components/ThemePersistence';

export const metadata: Metadata = {
  title: 'PantryPath — A little pantry inspiration',
  description: 'A few simple questions. A dinner made from what you already have.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><body><ThemePersistence/>{children}</body></html>;
}
