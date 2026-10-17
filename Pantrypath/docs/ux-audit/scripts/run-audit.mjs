import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SHOTS = path.join(ROOT, 'screenshots');
const RESULTS = path.join(ROOT, 'scripts', 'audit-results.json');
const BASE = 'http://localhost:3000';
const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

await fs.mkdir(SHOTS, { recursive: true });

const browser = await chromium.launch({ headless: true, executablePath: chromePath });
const findings = { runs: [], consoleErrors: [], requestFailures: [], responses: [], overlay: null };

function now() {
  return performance.now();
}

async function makePage(name, viewport, colorScheme = 'dark') {
  const context = await browser.newContext({
    viewport,
    colorScheme,
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  const run = {
    name,
    viewport,
    colorScheme,
    startedAt: new Date().toISOString(),
    timings: {},
    observations: [],
    screenshots: [],
  };
  findings.runs.push(run);
  page.on('console', (message) => {
    if (message.type() === 'error')
      findings.consoleErrors.push({ run: name, text: message.text() });
  });
  page.on('requestfailed', (request) =>
    findings.requestFailures.push({
      run: name,
      url: request.url(),
      failure: request.failure()?.errorText,
    }),
  );
  page.on('response', (response) => {
    if (response.url().includes('/api/') || response.status() >= 400)
      findings.responses.push({ run: name, url: response.url(), status: response.status() });
  });
  return { context, page, run };
}

async function shot(page, run, label, fullPage = true) {
  const filename = `${label}.png`;
  await page.screenshot({ path: path.join(SHOTS, filename), fullPage, animations: 'disabled' });
  run.screenshots.push(filename);
}

async function timed(run, key, action) {
  const start = now();
  await action();
  run.timings[key] = Math.round(now() - start);
}

async function setTheme(page, theme) {
  const target = theme === 'light' ? /Switch to light mode/ : /Switch to dark mode/;
  const toggle = page.getByRole('button', { name: target });
  if (await toggle.count()) await toggle.click();
  await page.waitForTimeout(100);
}

async function openDiscovery(page, run, theme = 'dark') {
  await timed(run, 'landingInteractiveMs', async () => {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.getByRole('link', { name: /Find my next meal/ }).waitFor();
  });
  await setTheme(page, theme);
  await shot(page, run, `${run.name}-landing-${theme}`);
  await timed(run, 'ctaToCuisineMs', async () => {
    await page.getByRole('link', { name: /Find my next meal/ }).click();
    await page.getByRole('heading', { name: 'What are you craving today?' }).waitFor();
  });
  await shot(page, run, `${run.name}-cuisine-${theme}`);
}

async function continueCuisine(page) {
  await page.getByRole('button', { name: 'Continue to proteins' }).click();
  await page.getByRole('heading', { name: 'Which proteins do you have?' }).waitFor();
}

async function skipPantryStage(page, heading, screenshot, run) {
  await page.getByRole('heading', { name: heading }).waitFor();
  await shot(page, run, screenshot);
  await page.getByRole('button', { name: 'None / skip' }).click();
}

async function captureQuestion(page, run, label) {
  const heading = page.getByRole('heading', { name: /^Do you have / });
  if (await heading.count()) {
    await heading.waitFor();
    await shot(page, run, label);
    return await heading.textContent();
  }
  return null;
}

async function goToResults(page) {
  const show = page.getByRole('button', { name: /Show me what/ });
  if ((await show.count()) && (await show.isVisible())) await show.click();
  else {
    const view = page.getByRole('button', { name: /View recipe results/ });
    if (await view.count()) await view.click();
  }
  await page.getByRole('heading', { name: 'Recipes for your pantry' }).waitFor();
}

async function recordResults(page, run, label) {
  await shot(page, run, label);
  const cards = page.locator('.recipe-grid-card');
  run.observations.push({
    resultCardsRendered: await cards.count(),
    resultTitles: await cards.locator('h3').allTextContents(),
  });
  const images = await page.locator('img').evaluateAll((images) =>
    images.map((image) => ({
      src: image.currentSrc || image.src,
      complete: image.complete,
      naturalWidth: image.naturalWidth,
    })),
  );
  run.observations.push({
    images,
    brokenImageCount: images.filter((image) => !image.complete || image.naturalWidth === 0).length,
  });
}

async function tiredWeeknight() {
  const { context, page, run } = await makePage(
    'tired-desktop',
    { width: 1440, height: 900 },
    'dark',
  );
  const start = now();
  await openDiscovery(page, run, 'dark');
  await continueCuisine(page);
  await skipPantryStage(page, 'Which proteins do you have?', 'tired-desktop-protein-dark', run);
  await skipPantryStage(
    page,
    'Which grains or starches do you have?',
    'tired-desktop-starch-dark',
    run,
  );
  await skipPantryStage(page, 'Which vegetables do you have?', 'tired-desktop-vegetable-dark', run);
  await page.getByRole('heading', { name: /^Do you have / }).waitFor();
  for (let i = 0; i < 2; i++) {
    const q = await captureQuestion(page, run, `tired-desktop-question-${i + 1}-dark`);
    if (!q) break;
    await page.getByRole('button', { name: 'Skip' }).click();
    await page.waitForTimeout(250);
  }
  await goToResults(page);
  run.timings.fullFlowMs = Math.round(now() - start);
  await recordResults(page, run, 'tired-desktop-results-dark');
  await context.close();
}

async function fridgeCleaner() {
  const { context, page, run } = await makePage(
    'fridge-desktop',
    { width: 1440, height: 900 },
    'light',
  );
  await openDiscovery(page, run, 'light');
  await continueCuisine(page);
  const stages = [
    ['Which proteins do you have?', 'fridge-desktop-protein-light'],
    ['Which grains or starches do you have?', 'fridge-desktop-starch-light'],
    ['Which vegetables do you have?', 'fridge-desktop-vegetable-light'],
  ];
  for (const [heading, label] of stages) {
    await page.getByRole('heading', { name: heading }).waitFor();
    const showAll = page.getByRole('button', { name: /^Show all / });
    if (await showAll.count()) await showAll.click();
    await page.waitForTimeout(150);
    const chips = page.locator('.ingredient-chip');
    const texts = (await chips.allTextContents()).map((text) => text.trim()).filter(Boolean);
    const normalized = texts.map((text) => text.toLowerCase().replace(/\s+/g, ' '));
    const duplicates = normalized.filter((text, index) => normalized.indexOf(text) !== index);
    run.observations.push({
      stage: heading,
      chipCount: texts.length,
      duplicates: [...new Set(duplicates)],
      first20: texts.slice(0, 20),
    });
    const limit = Math.min(9, await chips.count());
    for (let index = 0; index < limit; index++) await chips.nth(index).click();
    await shot(page, run, label);
    const continueButton = page.getByRole('button', {
      name: heading.toLowerCase().includes('vegetables')
        ? 'Continue to smart questions'
        : 'Continue',
      exact: true,
    });
    await continueButton.click();
  }
  const question = await captureQuestion(page, run, 'fridge-desktop-question-light');
  if (question) {
    await page.getByRole('button', { name: 'Yes' }).click();
    await page.waitForTimeout(250);
  }
  await goToResults(page);
  await recordResults(page, run, 'fridge-desktop-results-light');
  const pantry = page.getByRole('button', { name: /My pantry/ });
  if (await pantry.count()) {
    await pantry.click();
    await shot(page, run, 'fridge-desktop-pantry-light');
  }
  await context.close();
}

async function pickyTablet() {
  const { context, page, run } = await makePage(
    'picky-tablet',
    { width: 820, height: 1180 },
    'dark',
  );
  await openDiscovery(page, run, 'dark');
  const indian = page.getByRole('button', { name: 'Indian', exact: true });
  if (await indian.count()) await indian.click();
  const spicy = page.getByRole('button', { name: 'Spicy', exact: true });
  if (await spicy.count()) await spicy.click();
  await shot(page, run, 'picky-tablet-cuisine-spicy-dark');
  await continueCuisine(page);
  const chicken = page.getByRole('button', { name: /Chicken breast|Chicken/, exact: true }).first();
  if (await chicken.count()) await chicken.click();
  await shot(page, run, 'picky-tablet-protein-dark');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await skipPantryStage(
    page,
    'Which grains or starches do you have?',
    'picky-tablet-starch-dark',
    run,
  );
  await skipPantryStage(page, 'Which vegetables do you have?', 'picky-tablet-vegetable-dark', run);
  const asked = [];
  for (let index = 0; index < 6; index++) {
    const heading = page.getByRole('heading', { name: /^Do you have / });
    if (!(await heading.count()) || !(await heading.isVisible())) break;
    asked.push(await heading.textContent());
    await shot(page, run, `picky-tablet-question-${index + 1}-dark`);
    await page.getByRole('button', { name: 'No' }).click();
    await page.waitForTimeout(280);
  }
  run.observations.push({ asked });
  await goToResults(page);
  await recordResults(page, run, 'picky-tablet-results-dark');
  await context.close();
}

async function confusedTablet() {
  const { context, page, run } = await makePage(
    'confused-tablet',
    { width: 820, height: 1180 },
    'light',
  );
  await openDiscovery(page, run, 'light');
  const cuisineButtons = page.locator('.cuisine-grid .ingredient-chip');
  if ((await cuisineButtons.count()) > 2) await cuisineButtons.nth(2).click();
  await continueCuisine(page);
  const chips = page.locator('.ingredient-chip');
  if (await chips.count()) {
    await chips.first().click();
    await chips.first().click();
  }
  await page.getByRole('button', { name: 'Previous step' }).click();
  await shot(page, run, 'confused-tablet-back-cuisine-light');
  await page.getByRole('button', { name: /Return to protein/ }).click();
  if (await page.locator('.ingredient-chip').count())
    await page.locator('.ingredient-chip').first().click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Which proteins do you have?' }).waitFor();
  run.observations.push({
    selectionAfterRefresh: await page
      .locator('.ingredient-chip[aria-pressed="true"]')
      .allTextContents(),
  });
  await shot(page, run, 'confused-tablet-refresh-protein-light');
  await page.goBack();
  await page.waitForTimeout(250);
  run.observations.push({
    urlAfterBrowserBack: page.url(),
    headingAfterBrowserBack: await page
      .locator('h1,h2')
      .first()
      .textContent()
      .catch(() => null),
  });
  await shot(page, run, 'confused-tablet-browser-back-light');
  await context.close();
}

async function keyboardOnly() {
  const { context, page, run } = await makePage(
    'keyboard-desktop',
    { width: 1440, height: 900 },
    'dark',
  );
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  const cta = page.getByRole('link', { name: /Find my next meal/ });
  await cta.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'What are you craving today?' }).waitFor();
  await shot(page, run, 'keyboard-desktop-cuisine-focus-dark');
  const anything = page.getByRole('button', { name: 'Anything', exact: true });
  await anything.focus();
  await page.keyboard.press('Space');
  const continueCuisineButton = page.getByRole('button', { name: 'Continue to proteins' });
  await continueCuisineButton.focus();
  await page.keyboard.press('Enter');
  for (const [heading, nextName] of [
    ['Which proteins do you have?', 'None / skip'],
    ['Which grains or starches do you have?', 'None / skip'],
    ['Which vegetables do you have?', 'None / skip'],
  ]) {
    await page.getByRole('heading', { name: heading }).waitFor();
    const control = page.getByRole('button', { name: nextName });
    await control.focus();
    const style = await control.evaluate((element) => ({
      outline: getComputedStyle(element).outline,
      outlineWidth: getComputedStyle(element).outlineWidth,
    }));
    run.observations.push({ heading, focusedControl: nextName, focusStyle: style });
    await page.keyboard.press('Enter');
  }
  await page.getByRole('heading', { name: /^Do you have / }).waitFor();
  const questions = [];
  for (const key of ['y', 'n', 's']) {
    const heading = page.getByRole('heading', { name: /^Do you have / });
    if (!(await heading.count())) break;
    questions.push(await heading.textContent());
    await page.keyboard.press(key);
    await page.waitForTimeout(300);
  }
  await page.keyboard.press('z');
  await page.waitForTimeout(300);
  run.observations.push({
    shortcutQuestions: questions,
    headingAfterUndo: await page
      .getByRole('heading', { name: /^Do you have / })
      .textContent()
      .catch(() => null),
  });
  await shot(page, run, 'keyboard-desktop-question-shortcuts-dark');
  const show = page.getByRole('button', { name: /Show me what/ });
  await show.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Recipes for your pantry' }).waitFor();
  await recordResults(page, run, 'keyboard-desktop-results-dark');
  await context.close();
}

async function mobileThumb(theme = 'dark') {
  const name = `mobile-thumb-${theme}`;
  const { context, page, run } = await makePage(name, { width: 390, height: 844 }, theme);
  await openDiscovery(page, run, theme);
  await continueCuisine(page);
  const first = page.locator('.ingredient-chip').first();
  if (await first.count()) await first.click();
  await shot(page, run, `${name}-protein`);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await shot(page, run, `${name}-starch`);
  await page.getByRole('button', { name: 'None / skip' }).click();
  await shot(page, run, `${name}-vegetable`);
  await page.getByRole('button', { name: 'None / skip' }).click();
  await page.getByRole('heading', { name: /^Do you have / }).waitFor();
  await shot(page, run, `${name}-question`);
  const matchBar = page.getByRole('button', { name: /matches.*See preview/i });
  if (await matchBar.count()) {
    const box = await matchBar.boundingBox();
    run.observations.push({ mobileMatchBarBox: box });
    await matchBar.click();
    await shot(page, run, `${name}-match-sheet`);
    await page.getByRole('button', { name: 'Close recipe preview' }).click();
  }
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.waitForTimeout(250);
  await goToResults(page);
  await recordResults(page, run, `${name}-results`);
  const viewportWidth = await page.evaluate(() => document.documentElement.clientWidth);
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  const smallTargets = await page.locator('button:visible,a:visible').evaluateAll((elements) =>
    elements
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          text: (element.getAttribute('aria-label') || element.textContent || '')
            .trim()
            .slice(0, 60),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        };
      })
      .filter((item) => item.width < 44 || item.height < 44),
  );
  run.observations.push({
    viewportWidth,
    scrollWidth,
    horizontalOverflow: scrollWidth > viewportWidth,
    smallTargets,
  });
  await context.close();
}

async function slowNetwork() {
  const { context, page, run } = await makePage(
    'slow3g-mobile',
    { width: 390, height: 844 },
    'dark',
  );
  const session = await context.newCDPSession(page);
  await session.send('Network.enable');
  await session.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 400,
    downloadThroughput: 50 * 1024,
    uploadThroughput: 20 * 1024,
    connectionType: 'cellular3g',
  });
  const start = now();
  await page.goto(`${BASE}/discover`, { waitUntil: 'domcontentloaded' });
  await page
    .getByRole('heading', { name: 'What are you craving today?' })
    .waitFor({ timeout: 30_000 });
  run.timings.slow3gDiscoverInteractiveMs = Math.round(now() - start);
  await shot(page, run, 'slow3g-mobile-cuisine-dark');
  await context.close();
}

async function inspectOverlay() {
  const { context, page, run } = await makePage(
    'dev-overlay',
    { width: 1440, height: 900 },
    'dark',
  );
  await page.goto(`${BASE}/discover`, { waitUntil: 'networkidle' });
  const portal = page.locator('nextjs-portal');
  const text = await portal.allTextContents().catch(() => []);
  const issueButton = page.getByRole('button', { name: /Open Next.js Dev Tools/ });
  let opened = false;
  if (await issueButton.count()) {
    await issueButton.click().catch(() => {});
    opened = true;
    await page.waitForTimeout(300);
  }
  findings.overlay = {
    portalText: text,
    opened,
    bodyTextAfterOpen: (await page.locator('body').innerText()).slice(-2000),
  };
  await shot(page, run, 'dev-overlay-desktop-dark');
  await context.close();
}

try {
  await tiredWeeknight();
  await fridgeCleaner();
  await pickyTablet();
  await confusedTablet();
  await keyboardOnly();
  await mobileThumb('dark');
  await mobileThumb('light');
  await slowNetwork();
  await inspectOverlay();
} finally {
  await browser.close();
  await fs.writeFile(RESULTS, JSON.stringify(findings, null, 2));
}

console.log(
  JSON.stringify(
    {
      runs: findings.runs.map((run) => ({
        name: run.name,
        timings: run.timings,
        observations: run.observations,
      })),
      consoleErrors: findings.consoleErrors,
      requestFailures: findings.requestFailures,
      responses: findings.responses,
      overlay: findings.overlay,
    },
    null,
    2,
  ),
);
