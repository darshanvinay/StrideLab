import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

const browser = await chromium.launch({
  headless: true,
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
});
const context = await browser.newContext({ viewport: { width: 820, height: 1180 } });
const auditRoot = path.resolve(import.meta.dirname, '..');
const page = await context.newPage();
await page.goto('http://localhost:3000/discover');
await page.getByRole('heading', { name: 'What are you craving today?' }).waitFor();
await page.getByRole('button', { name: 'Indian', exact: true }).click();
await page.getByRole('button', { name: 'Continue to proteins' }).click();
for (const heading of [
  'Which proteins do you have?',
  'Which grains or starches do you have?',
  'Which vegetables do you have?',
]) {
  await page.getByRole('heading', { name: heading }).waitFor();
  await page.getByRole('button', { name: 'None / skip' }).click();
}
const steps = [];
for (let index = 0; index < 20; index++) {
  const question = page.getByRole('heading', { name: /^Do you have / });
  if (!(await question.count()) || !(await question.isVisible())) break;
  steps.push({
    question: await question.textContent(),
    count: await page.locator('.match-metric').first().locator('.match-count').textContent(),
  });
  await page.getByRole('button', { name: 'No' }).click();
  await page.waitForTimeout(260);
}
const finished = (await page.getByText('YOUR SHORTLIST IS READY').count()) > 0;
const show = page.getByRole('button', { name: /Show me what|View recipe results/ }).first();
if (await show.count()) await show.click();
await page.getByRole('heading', { name: 'Recipes for your pantry' }).waitFor();
const output = {
  steps,
  finished,
  finalCount: await page.locator('.results-toolbar').textContent(),
  cards: await page.locator('.recipe-grid-card').count(),
  relaxControl: (await page.getByRole('button', { name: /Reconsider/ }).count()) > 0,
};
await page.screenshot({
  path: path.join(auditRoot, 'screenshots', 'picky-tablet-no-until-stop.png'),
  fullPage: true,
  animations: 'disabled',
});
await fs.writeFile(
  path.join(auditRoot, 'scripts', 'zero-results.json'),
  JSON.stringify(output, null, 2),
);
console.log(JSON.stringify(output, null, 2));
await browser.close();
