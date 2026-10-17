import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
const normalizedCss = css.replace(/\s+/g, ' ');

function luminance(hex: string) {
  const channels = hex
    .match(/[a-f\d]{2}/gi)!
    .map((value) => Number.parseInt(value, 16) / 255)
    .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function ratio(foreground: string, background: string) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

function tokens(selector: string) {
  // CSS formatting may wrap comma-separated selectors without changing their meaning.
  const normalizedSelector = selector.replace(/\s+/g, ' ');
  const body =
    normalizedCss.match(
      new RegExp(`${normalizedSelector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]+)\\}`),
    )?.[1] ?? '';
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*(#[a-f\d]{6})/gi)].map((match) => [match[1], match[2]]),
  );
}

describe('theme contrast tokens', () => {
  it.each([
    [':root', '#131b17'],
    [":root[data-theme='light'], .app-shell[data-theme='light']", '#f7f7ef'],
  ])('%s meets text and control contrast', (selector, expectedBackground) => {
    const theme = tokens(selector);
    expect(theme.bg).toBe(expectedBackground);
    expect(ratio(theme.muted, theme.bg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(theme.quiet, theme.bg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(theme.line, theme.surface)).toBeGreaterThanOrEqual(3);
    expect(ratio(theme['accent-ink'], theme.accent)).toBeGreaterThanOrEqual(4.5);
  });
});
