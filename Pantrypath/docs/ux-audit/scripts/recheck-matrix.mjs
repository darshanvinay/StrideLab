import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const BASE = process.env.PANTRYPATH_BASE ?? 'http://localhost:3000';
const personas = ['tired', 'fridge', 'picky', 'confused', 'keyboard', 'one-thumb'];
const viewports = [
  ['desktop', { width: 1440, height: 900 }],
  ['tablet', { width: 820, height: 1180 }],
  ['mobile', { width: 390, height: 844 }],
];
const themes = ['dark', 'light'];
const results = [];
const browser = await chromium.launch({
  headless: true,
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
});

async function applyTheme(page, theme) {
  if ((await page.locator('html').getAttribute('data-theme')) === theme) return;
  await page.getByRole('button', { name: /Switch to (light|dark) mode/ }).click();
}

async function skipToQuestions(page, proteinAction) {
  await page.getByRole('button', { name: 'Continue to proteins' }).click();
  await page.getByRole('heading', { name: 'Which proteins do you have?' }).waitFor();
  if (proteinAction) await proteinAction();
  await page
    .getByRole('button', { name: proteinAction ? 'Continue' : 'None / skip', exact: true })
    .click();
  await page.getByRole('heading', { name: 'Which grains or starches do you have?' }).waitFor();
  await page.getByRole('button', { name: 'None / skip' }).click();
  await page.getByRole('heading', { name: 'Which vegetables do you have?' }).waitFor();
  await page.getByRole('button', { name: 'None / skip' }).click();
  await page.getByRole('heading', { name: /^Do you have / }).waitFor();
}

async function openResults(page) {
  const show = page.getByRole('button', { name: /Show me what/ });
  if (await show.count()) await show.click();
  else await page.getByRole('button', { name: /View recipe results/ }).click();
  await page.getByRole('heading', { name: 'Recipes for your pantry' }).waitFor();
}

for (const persona of personas)
  for (const [viewportName, viewport] of viewports)
    for (const theme of themes) {
      const context = await browser.newContext({ viewport, colorScheme: theme });
      const page = await context.newPage();
      const consoleErrors = [];
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
      });
      const started = performance.now();
      try {
        await page.goto(`${BASE}/discover`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('heading', { name: 'What are you craving today?' }).waitFor();
        await applyTheme(page, theme);

        if (persona === 'confused') {
          await page.getByRole('button', { name: 'Indian', exact: true }).click();
          await page.getByRole('button', { name: 'Continue to proteins' }).click();
          await page.goBack();
          await page.getByRole('heading', { name: 'What are you craving today?' }).waitFor();
        } else {
          if (persona === 'picky') {
            await page.getByRole('button', { name: 'Indian', exact: true }).click();
            await page.getByRole('button', { name: 'Spicy', exact: true }).first().click();
          }
          const pickProtein = ['fridge', 'picky', 'one-thumb'].includes(persona)
            ? async () => {
                const chicken = page
                  .getByRole('button', { name: /Chicken breast|Chicken/, exact: true })
                  .first();
                await chicken.click();
              }
            : null;
          await skipToQuestions(page, pickProtein);
          if (persona === 'keyboard') {
            await page.keyboard.press('y');
            await page.keyboard.press('n');
            await page.keyboard.press('s');
            await page.waitForTimeout(750);
          } else if (persona === 'picky') {
            for (let index = 0; index < 2; index++) {
              await page.getByRole('button', { name: 'No' }).click();
              await page.waitForTimeout(250);
            }
          } else await page.getByRole('button', { name: 'Skip' }).click();
          await openResults(page);
        }

        const filename = `recheck-${persona}-${viewportName}-${theme}.png`;
        await page.screenshot({
          path: path.join(ROOT, 'screenshots', filename),
          fullPage: false,
          animations: 'disabled',
        });
        results.push({
          persona,
          viewport: viewportName,
          theme,
          ok: true,
          elapsedMs: Math.round(performance.now() - started),
          url: page.url(),
          cards: await page.locator('.recipe-grid-card').count(),
          horizontalOverflow: await page.evaluate(
            () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
          ),
          screenshot: filename,
          consoleErrors,
        });
      } catch (error) {
        results.push({
          persona,
          viewport: viewportName,
          theme,
          ok: false,
          elapsedMs: Math.round(performance.now() - started),
          error: error instanceof Error ? error.message : String(error),
          consoleErrors,
        });
      } finally {
        await context.close();
      }
    }

await browser.close();
await fs.writeFile(
  path.join(ROOT, 'scripts', 'recheck-matrix.json'),
  `${JSON.stringify(results, null, 2)}\n`,
);
console.log(
  JSON.stringify(
    {
      runs: results.length,
      passed: results.filter((result) => result.ok).length,
      failed: results.filter((result) => !result.ok),
    },
    null,
    2,
  ),
);
