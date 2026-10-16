'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

type Theme = 'dark' | 'light';

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  }, []);

  function toggleTheme() {
    const next: Theme = (theme ?? document.documentElement.dataset.theme) === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('pantrypath-theme', next);
    setTheme(next);
  }

  const visibleTheme = theme ?? 'dark';
  return <button className="icon-button" type="button" aria-label={`Switch to ${visibleTheme === 'dark' ? 'light' : 'dark'} mode`} onClick={toggleTheme}>
    {visibleTheme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
  </button>;
}
