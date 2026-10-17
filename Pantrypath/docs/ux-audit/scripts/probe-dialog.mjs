import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

const browser = await chromium.launch({
  headless: true,
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.addInitScript(() =>
  sessionStorage.setItem(
    'pantrypath-discovery-v2',
    JSON.stringify({
      have: [],
      haveNot: [],
      asked: [],
      history: [],
      cuisine: null,
      mood: {},
      stage: 'results',
      maxStage: 5,
      page: 0,
    }),
  ),
);
const page = await context.newPage();
await page.goto('http://localhost:3000/discover');
await page.getByRole('heading', { name: 'Recipes for your pantry' }).waitFor();
const view = page.getByRole('button', { name: 'View recipe' }).first();
await view.focus();
const before = await page.evaluate(() => ({
  tag: document.activeElement?.tagName,
  text: document.activeElement?.textContent?.trim(),
}));
await page.keyboard.press('Enter');
await page.waitForFunction(
  () => document.querySelector('[role="dialog"] h2')?.textContent !== 'Loading recipe…',
);
const afterOpen = await page.evaluate(() => ({
  tag: document.activeElement?.tagName,
  text: document.activeElement?.textContent?.trim(),
  inDialog: Boolean(document.activeElement?.closest('[role="dialog"]')),
}));
await page.keyboard.press('Tab');
const afterTab = await page.evaluate(() => ({
  tag: document.activeElement?.tagName,
  text: document.activeElement?.textContent?.trim(),
  inDialog: Boolean(document.activeElement?.closest('[role="dialog"]')),
}));
await page.keyboard.press('Shift+Tab');
const afterShiftTab = await page.evaluate(() => ({
  tag: document.activeElement?.tagName,
  text: document.activeElement?.textContent?.trim(),
  inDialog: Boolean(document.activeElement?.closest('[role="dialog"]')),
  backgroundInert: [...document.querySelector('.app-shell').children]
    .filter((element) => !element.classList.contains('recipe-dialog-backdrop'))
    .every((element) => element.hasAttribute('inert')),
  bodyScrollLocked: document.body.style.overflow === 'hidden',
}));
await page.keyboard.press('Escape');
const afterClose = await page.evaluate(() => ({
  tag: document.activeElement?.tagName,
  text: document.activeElement?.textContent?.trim(),
}));
const result = { before, afterOpen, afterTab, afterShiftTab, afterClose };
await fs.writeFile(
  path.join(import.meta.dirname, 'dialog-results.json'),
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result, null, 2));
await browser.close();
