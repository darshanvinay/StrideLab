// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import PantryPathDatabase from './PantryPathDatabase';
import ThemeToggle from './ThemeToggle';

const questions = [
  'garlic',
  'ginger',
  'tomato',
  'onion',
  'lemon',
  'spinach',
  'mushroom',
  'cheese',
  'milk',
  'yogurt',
];
const ingredients = [
  { id: 'chicken', name: 'Chicken', category: 'protein', isStaple: false },
  { id: 'egg', name: 'Eggs', category: 'protein', isStaple: false },
  { id: 'rice', name: 'Rice', category: 'starch', isStaple: false },
  { id: 'potato', name: 'Potatoes', category: 'starch', isStaple: false },
  { id: 'carrot', name: 'Carrots', category: 'vegetable', isStaple: false },
  { id: 'salt', name: 'Salt', category: 'seasoning', isStaple: true },
  ...questions.map((id) => ({
    id,
    name: id.replace(/^./, (value) => value.toUpperCase()),
    category: 'other',
    isStaple: false,
  })),
];

function response(body: unknown, ok = true) {
  return { ok, status: ok ? 200 : 503, json: async () => body } as Response;
}

function discoveryBody(input: { asked?: string[]; cuisine?: string | null }) {
  const asked = input.asked ?? [];
  const question = questions.find((item) => !asked.includes(item)) ?? null;
  const candidateCount =
    input.cuisine === 'Indian'
      ? Math.max(10, 206 - asked.length * 17)
      : Math.max(10, 30 - asked.length * 2);
  return {
    question,
    questionRequiredCount: Math.floor(candidateCount / 2),
    questionEntropy: question ? 0.9 : 0,
    candidateCount,
    makeNowCount: Math.max(0, 3 - asked.length),
    nearMatchCount: Math.max(0, 12 - asked.length),
    continueAsking: question !== null,
    cuisines: ['Italian', 'Indian'],
    ingredients,
    results: [
      {
        id: 'recipe-1',
        title: 'Garden Supper',
        minutes: 25,
        spice: 1,
        heaviness: 1,
        effort: 1,
        cuisine: 'Italian',
        missing: [],
        requiredCount: 3,
        ownedCount: 3,
      },
    ],
  };
}

async function reachQuestions(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('heading', { name: 'What are you craving today?' });
  await user.click(screen.getByRole('button', { name: 'Continue to proteins' }));
  await user.click(screen.getByRole('button', { name: 'Chicken' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.click(screen.getByRole('button', { name: 'Rice' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.click(screen.getByRole('button', { name: 'Carrots' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  const finalContinue = await screen.findByRole('button', { name: 'Continue to smart questions' });
  await waitFor(() => expect(finalContinue).toBeEnabled());
  await user.click(finalContinue);
  await screen.findByRole('heading', { name: /Do you have garlic/ });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState({}, '', '/discover');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      const input = JSON.parse(String(options?.body ?? '{}'));
      return response(discoveryBody(input));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState({}, '', '/discover');
});

describe('database-backed discovery UI', () => {
  it('preserves stage selections and answers ten unique questions', async () => {
    const user = userEvent.setup();
    render(<PantryPathDatabase />);
    await reachQuestions(user);

    for (let index = 0; index < questions.length; index++) {
      await screen.findByRole('heading', { name: new RegExp(`Do you have ${questions[index]}`) });
      const action = (['Yes', 'No', 'Skip'] as const)[index % 3];
      await user.click(screen.getByRole('button', { name: action }));
      if (index < questions.length - 1)
        await screen.findByRole('heading', {
          name: new RegExp(`Do you have ${questions[index + 1]}`),
        });
      else await screen.findByText('How many questions did it take?');
    }

    const submitted = vi
      .mocked(fetch)
      .mock.calls.map((call) => JSON.parse(String(call[1]?.body ?? '{}')))
      .filter((body) => body.asked?.length);
    expect(submitted.at(-1).asked).toEqual(questions);
    expect(new Set(submitted.at(-1).asked)).toHaveLength(10);
    expect(submitted.at(-1).have).toEqual(
      expect.arrayContaining(['chicken', 'rice', 'carrot', 'garlic']),
    );
    expect(submitted.at(-1).haveNot).toContain('ginger');
  });

  it('queues rapid Y, N, S shortcuts and records all three in order', async () => {
    const user = userEvent.setup();
    render(<PantryPathDatabase />);
    await reachQuestions(user);
    fireEvent.keyDown(window, { key: 'y' });
    fireEvent.keyDown(window, { key: 'n' });
    fireEvent.keyDown(window, { key: 's' });

    await screen.findByRole('heading', { name: /Do you have onion/ });
    const submitted = vi
      .mocked(fetch)
      .mock.calls.map((call) => JSON.parse(String(call[1]?.body ?? '{}')))
      .filter((body) => body.asked?.length);
    expect(submitted.at(-1).asked).toEqual(['garlic', 'ginger', 'tomato']);
    expect(submitted.at(-1).have).toEqual(expect.arrayContaining(['garlic']));
    expect(submitted.at(-1).haveNot).toContain('ginger');
  });

  it('waits for the Indian request before showing the first question', async () => {
    const user = userEvent.setup();
    render(<PantryPathDatabase />);
    await screen.findByRole('heading', { name: 'What are you craving today?' });
    await user.click(screen.getByRole('button', { name: 'Indian' }));
    await user.click(screen.getByRole('button', { name: 'Continue to proteins' }));
    await user.click(screen.getByRole('button', { name: 'None / skip' }));
    await user.click(screen.getByRole('button', { name: 'None / skip' }));
    await user.click(screen.getByRole('button', { name: 'None / skip' }));
    await user.click(screen.getByRole('button', { name: 'None / skip' }));

    expect(screen.getByRole('button', { name: 'Updating recommendations…' })).toBeDisabled();
    const ready = await screen.findByRole('button', { name: 'Continue to smart questions' });
    await user.click(ready);
    expect(screen.getByRole('heading', { name: /Do you have garlic/ })).toBeInTheDocument();
    const indianCalls = vi
      .mocked(fetch)
      .mock.calls.map((call) => JSON.parse(String(call[1]?.body ?? '{}')))
      .filter((body) => body.cuisine === 'Indian');
    expect(indianCalls.length).toBeGreaterThan(0);
  });

  it('keeps shopping recipes off unless the user enables them', async () => {
    const user = userEvent.setup();
    render(<PantryPathDatabase />);
    await screen.findByRole('heading', { name: 'What are you craving today?' });
    await user.click(screen.getByRole('button', { name: 'Continue to proteins' }));
    await user.click(screen.getByRole('button', { name: 'Chicken' }));
    await user.click(screen.getByRole('button', { name: 'View all matches' }));
    await user.click(screen.getByRole('switch', { name: 'Show recipes I’d need to shop for' }));
    await waitFor(() => {
      const submitted = vi
        .mocked(fetch)
        .mock.calls.map((call) => JSON.parse(String(call[1]?.body ?? '{}')));
      expect(submitted.at(-1)).toMatchObject({ showShop: true });
      expect(submitted.at(-1).selected).toEqual(expect.arrayContaining(['chicken', 'salt']));
    });
  });

  it('keeps the last results visible after failure and recovers with retry', async () => {
    const user = userEvent.setup();
    render(<PantryPathDatabase />);
    await reachQuestions(user);
    await user.click(screen.getByRole('button', { name: /Show me what/ }));
    expect(await screen.findByRole('heading', { name: 'Garden Supper' })).toBeInTheDocument();

    vi.mocked(fetch).mockResolvedValueOnce(
      response({ error: 'Recipes could not be refreshed. Please try again.' }, false),
    );
    await user.click(screen.getAllByRole('button', { name: 'Spicy' })[0]);
    expect(await screen.findByRole('alert')).toHaveTextContent('last results are still shown');
    expect(screen.getByRole('heading', { name: 'Garden Supper' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('keeps a saved answer after a failed refresh and advances after retry', async () => {
    const user = userEvent.setup();
    render(<PantryPathDatabase />);
    await reachQuestions(user);
    vi.mocked(fetch).mockResolvedValueOnce(
      response({ error: 'Recipes could not be refreshed. Please try again.' }, false),
    );
    await user.click(screen.getByRole('button', { name: 'Yes' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: /Do you have ginger/ })).toBeInTheDocument();
    const submitted = vi
      .mocked(fetch)
      .mock.calls.map((call) => JSON.parse(String(call[1]?.body ?? '{}')));
    expect(submitted.at(-1).asked).toContain('garlic');
    expect(submitted.at(-1).have).toContain('garlic');
  });

  it('persists explicit theme changes', async () => {
    document.documentElement.dataset.theme = 'light';
    const user = userEvent.setup();
    render(<ThemeToggle />);
    await user.click(await screen.findByRole('button', { name: 'Switch to dark mode' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem('pantrypath-theme')).toBe('dark');
  });

  it('restores discovery progress and lets the user remove a pantry item', async () => {
    const user = userEvent.setup();
    render(<PantryPathDatabase />);
    await screen.findByRole('heading', { name: 'What are you craving today?' });
    await user.click(screen.getByRole('button', { name: 'Continue to proteins' }));
    await user.click(screen.getByRole('button', { name: 'Chicken' }));
    await waitFor(() =>
      expect(sessionStorage.getItem('pantrypath-discovery-v2')).toContain('chicken'),
    );

    cleanup();
    render(<PantryPathDatabase />);
    expect(
      await screen.findByRole('heading', { name: 'Which proteins do you have?' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /My pantry 2/ }));
    await user.click(screen.getByRole('button', { name: 'Remove Chicken' }));
    expect(screen.getByRole('button', { name: /My pantry 1/ })).toBeInTheDocument();
  });
});
