import { expect, test } from '@playwright/test';

const ingredients = [
  ['shrimp', 'Prawns', 'protein'],
  ['rice', 'Rice', 'starch'],
  ['onion', 'Onion', 'vegetable'],
  ['garlic', 'Garlic', 'other'],
  ['cumin', 'Cumin', 'seasoning'],
  ['ground-coriander', 'Ground coriander', 'seasoning'],
  ['turmeric', 'Turmeric', 'seasoning'],
  ['chili-powder', 'Chili powder', 'seasoning'],
  ['salt', 'Salt', 'seasoning'],
].map(([id, name, category]) => ({ id, name, category, isStaple: id === 'salt', frequency: 100 }));

test('Prawn Curry qualifies only while every required ingredient is covered', async ({ page }) => {
  await page.route('**/api/discover', async (route) => {
    const input = route.request().postDataJSON();
    const required = [
      'shrimp',
      'rice',
      'onion',
      'garlic',
      'cumin',
      'ground-coriander',
      'turmeric',
      'chili-powder',
      'salt',
    ];
    const ready = required.every((id) => input.have.includes(id));
    await route.fulfill({
      json: {
        question: null,
        questionRequiredCount: 0,
        questionEntropy: 0,
        candidateCount: ready ? 1 : 0,
        makeNowCount: ready ? 1 : 0,
        nearMatchCount: 0,
        continueAsking: false,
        cuisines: ['Indian'],
        ingredients,
        results: ready
          ? [
              {
                id: 'food-448834',
                title: 'Prawn Curry - Quick and Easy',
                minutes: 22,
                spice: 2,
                heaviness: 1,
                effort: 2,
                cuisine: 'Indian',
                tier: 'ready',
                missing: [],
                requiredCount: required.length,
                coveredCount: required.length,
              },
            ]
          : [],
      },
    });
  });
  await page.goto('/discover');
  await page.getByRole('button', { name: 'Indian' }).click();
  await page.getByRole('button', { name: 'Continue to proteins' }).click();
  await page.getByRole('button', { name: 'Prawns' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Rice' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Onion' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  for (const name of ['Garlic', 'Cumin', 'Ground coriander', 'Turmeric', 'Chili powder'])
    await page.getByRole('button', { name }).click();
  await page.getByRole('button', { name: 'Continue to smart questions' }).click();
  await page.getByRole('button', { name: /View recipe results/ }).click();
  await expect(page.getByRole('heading', { name: 'Prawn Curry - Quick and Easy' })).toBeVisible();
  await page.getByRole('button', { name: /My pantry/ }).click();
  await page.getByRole('button', { name: 'Remove Turmeric' }).click();
  await expect(page.getByRole('heading', { name: 'Prawn Curry - Quick and Easy' })).toHaveCount(0);
});
