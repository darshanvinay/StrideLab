// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import PantryPathDatabase from './PantryPathDatabase';
import ThemeToggle from './ThemeToggle';

const questions = ['garlic', 'ginger', 'tomato', 'onion', 'lemon', 'spinach', 'mushroom', 'cheese', 'milk', 'yogurt'];
const ingredients = [
  { id: 'chicken', category: 'protein', isStaple: false },
  { id: 'egg', category: 'protein', isStaple: false },
  { id: 'rice', category: 'grain', isStaple: false },
  { id: 'potato', category: 'grain', isStaple: false },
  { id: 'carrot', category: 'vegetable', isStaple: false },
  { id: 'salt', category: 'seasoning', isStaple: true },
];

function response(body: unknown, ok = true) {
  return { ok, status: ok ? 200 : 503, json: async () => body } as Response;
}

function discoveryBody(input: { asked: string[] }) {
  const question = questions.find(item => !input.asked.includes(item)) ?? null;
  return {
    question,
    candidateCount: Math.max(5, 30 - input.asked.length * 2),
    continueAsking: question !== null,
    cuisines: ['Italian', 'Indian'], ingredients,
    results: [{ id: 'recipe-1', title: 'Garden supper', minutes: 25, spice: 1, heaviness: 1, effort: 1, cuisine: 'Italian', missing: [] }],
  };
}

async function reachQuestions(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('heading', { name: 'What are you craving today?' });
  await user.click(screen.getByRole('button', { name: 'Continue to proteins' }));
  await user.click(screen.getByRole('button', { name: 'Chicken' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.click(screen.getByRole('button', { name: 'Rice' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.click(screen.getByRole('button', { name: 'Carrot' }));
  await user.click(screen.getByRole('button', { name: 'Continue to smart questions' }));
  await screen.findByRole('heading', { name: /Do you have garlic/ });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Yes' })).toBeEnabled());
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options?: RequestInit) => {
    const input = JSON.parse(String(options?.body ?? '{}'));
    return response(discoveryBody(input));
  }));
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); sessionStorage.clear(); });

describe('database-backed discovery UI', () => {
  it('preserves stage selections and answers ten unique questions without overlapping rapid clicks', async () => {
    const user = userEvent.setup();
    render(<PantryPathDatabase />);
    await reachQuestions(user);

    for (let index = 0; index < questions.length; index++) {
      await screen.findByRole('heading', { name: new RegExp(`Do you have ${questions[index]}`) });
      const action = (['Yes', 'No', 'Skip'] as const)[index % 3];
      const button = screen.getByRole('button', { name: action });
      await waitFor(() => expect(button).toBeEnabled());
      if (index === 0) {
        fireEvent.click(button);
        fireEvent.click(button);
      } else {
        await user.click(button);
      }
      if (index < questions.length - 1) {
        await screen.findByRole('heading', { name: new RegExp(`Do you have ${questions[index + 1]}`) });
      } else {
        await screen.findByText('How many questions did it take?');
      }
    }

    expect(screen.getByText('How many questions did it take?')).toBeInTheDocument();
    const calls = vi.mocked(fetch).mock.calls.filter(call => call[0] === '/api/discover');
    const submitted = calls.map(call => JSON.parse(String(call[1]?.body ?? '{}'))).filter(body => body.asked?.length);
    expect(submitted.at(-1).asked).toEqual(questions);
    expect(new Set(submitted.at(-1).asked)).toHaveLength(10);
    expect(submitted.at(-1).have).toEqual(expect.arrayContaining(['chicken', 'rice', 'carrot', 'garlic']));
    expect(submitted.at(-1).haveNot).toContain('ginger');
  });

  it('keeps the last results visible after failure and recovers with retry', async () => {
    const user = userEvent.setup();
    render(<PantryPathDatabase />);
    await reachQuestions(user);
    await user.click(screen.getByRole('button', { name: /Show me what/ }));
    expect(await screen.findByRole('heading', { name: 'Garden supper' })).toBeInTheDocument();

    vi.mocked(fetch).mockResolvedValueOnce(response({ error: 'Recipes could not be refreshed. Please try again.' }, false));
    await user.click(screen.getByRole('button', { name: 'Spicy' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('last results are still shown');
    expect(screen.getByRole('heading', { name: 'Garden supper' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Garden supper' })).toBeInTheDocument();
  });

  it('keeps a saved answer, disables the stale question, and advances after retry', async () => {
    const user = userEvent.setup();
    render(<PantryPathDatabase />);
    await reachQuestions(user);
    vi.mocked(fetch).mockResolvedValueOnce(response({ error: 'Recipes could not be refreshed. Please try again.' }, false));

    await user.click(screen.getByRole('button', { name: 'Yes' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Do you have garlic/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Yes' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: /Do you have ginger/ })).toBeInTheDocument();
    const submitted = vi.mocked(fetch).mock.calls.map(call => JSON.parse(String(call[1]?.body ?? '{}')));
    expect(submitted.at(-1).asked).toContain('garlic');
    expect(submitted.at(-1).have).toContain('garlic');
  });

  it('persists explicit theme changes', async () => {
    document.documentElement.dataset.theme = 'light';
    const user = userEvent.setup();
    render(<ThemeToggle />);
    const toggle = await screen.findByRole('button', { name: 'Switch to dark mode' });
    await user.click(toggle);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem('pantrypath-theme')).toBe('dark');
  });

  it('restores discovery progress and lets the user remove a pantry item', async () => {
    const user = userEvent.setup();
    render(<PantryPathDatabase />);
    await screen.findByRole('heading', { name: 'What are you craving today?' });
    await user.click(screen.getByRole('button', { name: 'Continue to proteins' }));
    await user.click(screen.getByRole('button', { name: 'Chicken' }));
    await waitFor(() => expect(sessionStorage.getItem('pantrypath-discovery-v2')).toContain('chicken'));

    cleanup();
    render(<PantryPathDatabase />);
    expect(await screen.findByRole('heading', { name: 'Which proteins do you have?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /My pantry 1/ }));
    expect(screen.getByRole('heading', { name: 'Ingredients you have' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove Chicken' }));
    expect(screen.getByRole('button', { name: /My pantry 0/ })).toBeInTheDocument();
  });
});
