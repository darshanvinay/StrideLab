import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const browser = await chromium.launch({
  headless: true,
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  colorScheme: 'light',
});
const page = await context.newPage();
const observations = [];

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

async function pick(button) {
  const before = await metrics();
  const responsePromise = page.waitForResponse(
    (response) => response.url().includes('/api/discover') && response.status() === 200,
  );
  const label = (await button.textContent()).trim();
  await button.click();
  const response = await responsePromise;
  const body = await response.json();
  await page.waitForTimeout(380);
  observations.push({
    label,
    before,
    after: await metrics(),
    feedback: await page.locator('.match-metric .delta-chip').allTextContents(),
    api: { makeNow: body.makeNowCount, near: body.nearMatchCount },
  });
  return body;
}

await page.goto('http://localhost:3000/discover');
await page.getByRole('heading', { name: 'What are you craving today?' }).waitFor();
await page.getByRole('button', { name: 'Continue to proteins' }).click();
const plans = [
  ['Which proteins do you have?', 9],
  ['Which grains or starches do you have?', 8],
  ['Which vegetables do you have?', 10],
];
let latest;
for (const [heading, limit] of plans) {
  await page.getByRole('heading', { name: heading }).waitFor();
  const showAll = page.getByRole('button', { name: /^Show all / });
  if (await showAll.count()) await showAll.click();
  const chips = page.locator('.ingredient-groups .ingredient-chip');
  for (let index = 0; index < Math.min(limit, await chips.count()); index++)
    latest = await pick(chips.nth(index));
  const continueButton = page.locator('.category-actions .primary-button');
  await continueButton.waitFor();
  await continueButton.click();
}
await page.getByRole('heading', { name: /^Do you have / }).waitFor();
await page.getByRole('button', { name: /Show me what/ }).click();
await page.getByRole('heading', { name: 'Recipes for your pantry' }).waitFor();
const output = {
  selections: observations.length,
  everySelectionHadFeedback: observations.every((item) => item.feedback.length >= 2),
  observations,
  topResults: latest.results.slice(0, 10).map((recipe) => ({
    title: recipe.title,
    ownedCount: recipe.ownedCount,
    requiredCount: recipe.requiredCount,
    missing: recipe.missing.length,
    pantryScore: recipe.pantryScore,
  })),
};
await page.screenshot({
  path: path.join(ROOT, 'screenshots', 'recheck-fridge-27-results-light.png'),
  fullPage: true,
  animations: 'disabled',
});
await fs.writeFile(
  path.join(ROOT, 'scripts', 'fridge-recheck.json'),
  `${JSON.stringify(output, null, 2)}\n`,
);
console.log(
  JSON.stringify(
    {
      selections: output.selections,
      everySelectionHadFeedback: output.everySelectionHadFeedback,
      first: output.topResults.slice(0, 5),
      finalMetrics: observations.at(-1)?.after,
    },
    null,
    2,
  ),
);
await context.close();
await browser.close();
