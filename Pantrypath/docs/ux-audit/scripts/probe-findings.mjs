import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SHOTS = path.join(ROOT, 'screenshots');
const OUT = path.join(ROOT, 'scripts', 'probe-results.json');
const browser = await chromium.launch({
  headless: true,
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  colorScheme: 'dark',
});
const page = await context.newPage();
const result = {
  counts: {},
  questions: {},
  images: [],
  imageFailures: [],
  detail: {},
  skipLink: {},
  zeroState: {},
  theme: {},
};
page.on('response', (response) => {
  if (response.request().resourceType() === 'image' && response.status() >= 400)
    result.imageFailures.push({ status: response.status(), url: response.url() });
});
page.on('requestfailed', (request) => {
  if (request.resourceType() === 'image')
    result.imageFailures.push({ failure: request.failure()?.errorText, url: request.url() });
});

async function count() {
  return Number(
    (await page.locator('.match-metric').first().locator('.match-count').textContent()).replaceAll(
      ',',
      '',
    ),
  );
}
async function metrics() {
  return page
    .locator('.match-metric')
    .evaluateAll((items) =>
      Object.fromEntries(
        items.map((item) => [
          item.querySelector(':scope > span')?.textContent,
          Number(item.querySelector('.match-count')?.textContent?.replaceAll(',', '')),
        ]),
      ),
    );
}

await page.goto('http://localhost:3000/discover');
await page.getByRole('heading', { name: 'What are you craving today?' }).waitFor();
result.skipLink = await page.locator('.skip-link').evaluate((element) => {
  const style = getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  return {
    focused: document.activeElement === element,
    display: style.display,
    visibility: style.visibility,
    opacity: style.opacity,
    transform: style.transform,
    rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
  };
});
result.counts.initial = await count();
result.counts.initialMetrics = await metrics();

const responseCuisine = page.waitForResponse(
  (response) => response.url().includes('/api/discover') && response.status() === 200,
);
await page.getByRole('button', { name: 'Indian', exact: true }).click();
await responseCuisine;
await page.waitForTimeout(450);
result.counts.afterCuisineIndian = await count();
const responseMood = page.waitForResponse(
  (response) => response.url().includes('/api/discover') && response.status() === 200,
);
await page.getByRole('button', { name: 'Spicy', exact: true }).click();
await responseMood;
await page.waitForTimeout(450);
result.counts.afterSpicyMood = await count();
await page.getByRole('button', { name: 'Continue to proteins' }).click();
const chicken = page.getByRole('button', { name: 'Chicken breast', exact: true });
const responseChicken = page.waitForResponse(
  (response) => response.url().includes('/api/discover') && response.status() === 200,
);
await chicken.click();
await responseChicken;
await page.waitForTimeout(450);
result.counts.afterChickenBreast = await count();
result.counts.afterChickenBreastMetrics = await metrics();
await page.getByRole('button', { name: 'Continue', exact: true }).click();
const rice = page.getByRole('button', { name: 'Rice', exact: true });
const responseRice = page.waitForResponse(
  (response) => response.url().includes('/api/discover') && response.status() === 200,
);
await rice.click();
await responseRice;
await page.waitForTimeout(450);
result.counts.afterRice = await count();
result.counts.afterRiceMetrics = await metrics();
await page.getByRole('button', { name: 'Continue', exact: true }).click();
const onion = page.getByRole('button', { name: 'Onion', exact: true });
const responseOnion = page.waitForResponse(
  (response) => response.url().includes('/api/discover') && response.status() === 200,
);
await onion.click();
await responseOnion;
await page.waitForTimeout(450);
result.counts.afterOnion = await count();
result.counts.afterOnionMetrics = await metrics();
await page.getByRole('button', { name: 'Continue to smart questions' }).click();
const question = page.getByRole('heading', { name: /^Do you have / });
await question.waitFor();
result.questions.first = await question.textContent();
result.questions.countBeforeNo = await count();
let started = performance.now();
await page.keyboard.press('n');
await page.waitForFunction(
  (first) => document.querySelector('.question-content h2')?.textContent !== first,
  result.questions.first,
);
result.questions.noAdvanceMs = Math.round(performance.now() - started);
result.questions.second = await question.textContent();
await page.waitForTimeout(450);
result.questions.countAfterNo = await count();
started = performance.now();
await page.keyboard.press('y');
await page.waitForTimeout(50);
await page.keyboard.press('s');
await page.waitForFunction(
  (second) => document.querySelector('.question-content h2')?.textContent !== second,
  result.questions.second,
);
result.questions.rapidAdvanceMs = Math.round(performance.now() - started);
result.questions.afterRapidKeys = await question.textContent();
result.questions.answeredLabelAfterRapid = await page.locator('.question-stats span').textContent();

await page.getByRole('button', { name: /Show me what/ }).click();
await page.getByRole('heading', { name: 'Recipes for your pantry' }).waitFor();
const cards = page.locator('.recipe-grid-card');
for (let i = 0; i < (await cards.count()); i++) {
  const card = cards.nth(i);
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(180);
  const title = await card.locator('h3').textContent();
  const img = card.locator('img');
  const fallback = card.locator('[role="img"]');
  const state = (await img.count())
    ? await img.evaluate((image) => ({
        complete: image.complete,
        naturalWidth: image.naturalWidth,
        src: image.currentSrc || image.src,
      }))
    : null;
  result.images.push({ title, image: state, fallback: (await fallback.count()) > 0 });
}
await page.screenshot({
  path: path.join(SHOTS, 'probe-results-after-scroll-dark.png'),
  fullPage: true,
  animations: 'disabled',
});
const firstCard = cards.first();
await firstCard.scrollIntoViewIfNeeded();
result.detail.cardTitle = await firstCard.locator('h3').textContent();
result.detail.cardStatus = await firstCard.locator('.recipe-card-badges').textContent();
await firstCard.getByRole('button', { name: 'View recipe' }).click();
await page.getByRole('dialog').waitFor();
await page.waitForFunction(
  () => document.querySelector('[role="dialog"] h2')?.textContent !== 'Loading recipe…',
);
result.detail.dialogTitle = await page
  .getByRole('dialog')
  .getByRole('heading', { level: 2 })
  .textContent();
result.detail.ingredients = await page
  .getByRole('dialog')
  .locator('.detail-ingredients li')
  .allTextContents();
await page.screenshot({
  path: path.join(SHOTS, 'probe-recipe-detail-dark.png'),
  fullPage: false,
  animations: 'disabled',
});
await page.getByRole('button', { name: 'Close recipe details' }).click();

const toggle = page.getByRole('button', { name: 'Switch to light mode' });
await toggle.click();
result.theme.afterToggle = await page.locator('html').getAttribute('data-theme');
await page.reload();
await page.getByRole('heading', { name: 'Recipes for your pantry' }).waitFor();
result.theme.afterRefresh = await page.locator('html').getAttribute('data-theme');

await context.close();
await browser.close();
await fs.writeFile(OUT, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
