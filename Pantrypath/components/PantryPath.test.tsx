// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';

const fixtures = vi.hoisted(() => {
  const ingredients = [
    { id: 'egg', category: 'protein', isStaple: false },
    { id: 'chicken', category: 'protein', isStaple: false },
    { id: 'carrot', category: 'vegetable', isStaple: false },
    { id: 'tomato', category: 'vegetable', isStaple: false },
    { id: 'onion', category: 'vegetable', isStaple: false },
    { id: 'green-onion', category: 'vegetable', isStaple: false },
    { id: 'rice', category: 'grain', isStaple: false },
    { id: 'bread', category: 'grain', isStaple: false },
    { id: 'salt', category: 'seasoning', isStaple: true },
  ];
  const recipes = Array.from({ length: 12 }, (_, i) => ({
    id: `r${String(i).padStart(2, '0')}`,
    title: `Dinner ${i + 1}`,
    required: [
      i < 6 ? 'egg' : 'chicken',
      i % 2 ? 'tomato' : 'carrot',
      i % 3 ? 'rice' : 'bread',
      'salt',
    ],
    optional: [],
    minutes: 30 + i * 5,
    spice: i % 4,
    heaviness: i % 4,
    effort: i % 4,
    tags: [],
  }));
  recipes[0] = {
    ...recipes[0],
    title: 'Egg garden bowl',
    required: ['egg', 'carrot', 'rice', 'salt'],
  };
  recipes[1] = {
    ...recipes[1],
    title: 'Spring onion rice',
    required: ['egg', 'green-onion', 'rice'],
  };
  recipes[2] = { ...recipes[2], title: 'Ten minute dinner', minutes: 10 };
  return { ingredients, recipes };
});
vi.mock('../data/recipes.json', () => ({ default: fixtures.recipes }));
vi.mock('../data/ingredients.json', () => ({ default: fixtures.ingredients }));
vi.mock('../data/recipe-meta.json', () => ({
  default: {
    'Egg garden bowl': {
      cuisine: 'Turkish',
      category: 'Vegetarian',
      image: 'https://example.test/egg.jpg',
    },
    'Dinner 1': {
      cuisine: 'Turkish',
      category: 'Chicken',
      image: 'https://example.test/dinner.jpg',
    },
  },
}));
import PantryPath from './PantryPath';

afterEach(cleanup);

async function skipCategories(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Show me every cuisine' }));
  for (let i = 0; i < 3; i++)
    await user.click(screen.getByRole('button', { name: 'Skip this step' }));
}

function firstResult() {
  return screen.getAllByRole('article')[0];
}

describe('PantryPath UI', () => {
  it('adds selected category ingredients without ruling out unselected ingredients', async () => {
    const user = userEvent.setup();
    render(<PantryPath />);
    await user.click(screen.getByRole('button', { name: 'Show me every cuisine' }));
    await user.click(screen.getByRole('button', { name: 'Egg' }));
    expect(screen.getByRole('button', { name: 'Egg' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Next up: veg' }));
    await user.click(screen.getByRole('button', { name: 'Carrot' }));
    await user.click(screen.getByRole('button', { name: 'Next up: carbs' }));
    await user.click(screen.getByRole('button', { name: 'Rice' }));
    await user.click(screen.getByRole('button', { name: 'Find my dinner' }));
    expect(screen.getByRole('tab', { name: 'Best matches 12' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('article', { name: 'Egg garden bowl' })).getByText(
        'You have everything',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/0 answered/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Do you have/ })).toBeInTheDocument();
  });

  it('supports Y/N/S, skip without elimination, and undo after automatic stopping', async () => {
    const user = userEvent.setup();
    render(<PantryPath />);
    await skipCategories(user);
    const firstQuestion = screen.getByRole('heading', { name: /Do you have/ }).textContent;
    await user.keyboard('s');
    expect(screen.getByRole('tab', { name: 'Best matches 12' })).toBeInTheDocument();
    expect(screen.getByText(/1 answered/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Do you have/ }).textContent).not.toBe(
      firstQuestion,
    );
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('heading', { name: /Do you have/ }).textContent).toBe(firstQuestion);
    await user.keyboard('y');
    expect(screen.getByRole('tab', { name: 'Best matches 12' })).toBeInTheDocument();
    expect(screen.getByText(/1 answered/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    for (let i = 0; i < 10 && screen.queryByRole('button', { name: 'No' }); i++)
      await user.keyboard('n');
    expect(screen.queryByRole('heading', { name: /Do you have/ })).not.toBeInTheDocument();
    expect(screen.getByText('How many questions did it take?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo last answer' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Undo last answer' }));
    expect(screen.getByRole('heading', { name: /Do you have/ })).toBeInTheDocument();
  });

  it('re-ranks moods live, makes Light/Hearty exclusive, and supports Quick without changing the core', async () => {
    const user = userEvent.setup();
    render(<PantryPath />);
    await user.click(screen.getByRole('button', { name: 'Hearty' }));
    expect(firstResult()).toHaveAccessibleName('Dinner 4');
    await user.click(screen.getByRole('button', { name: 'Light' }));
    expect(screen.getByRole('button', { name: 'Hearty' })).toHaveAttribute('aria-pressed', 'false');
    expect(firstResult()).toHaveAccessibleName('Egg garden bowl');
    await user.click(screen.getByRole('button', { name: 'Quick' }));
    expect(firstResult()).toHaveAccessibleName('Ten minute dinner');
    await user.click(screen.getByRole('button', { name: 'Quick' }));
    expect(firstResult()).toHaveAccessibleName('Egg garden bowl');
  });

  it('shows available substitutions in the one-away tab', async () => {
    const user = userEvent.setup();
    render(<PantryPath />);
    await user.click(screen.getByRole('button', { name: 'Show me every cuisine' }));
    await user.click(screen.getByRole('button', { name: 'Egg' }));
    await user.click(screen.getByRole('button', { name: 'Next up: veg' }));
    await user.click(screen.getByRole('button', { name: 'Onion' }));
    await user.click(screen.getByRole('button', { name: 'Next up: carbs' }));
    await user.click(screen.getByRole('button', { name: 'Rice' }));
    await user.click(screen.getByRole('tab', { name: /One ingredient away/ }));
    const card = screen.getByRole('article', { name: 'Spring onion rice' });
    expect(within(card).getByText('Try onion')).toBeInTheDocument();
    expect(
      within(card).getByText('Use a smaller amount; raw onion is stronger.'),
    ).toBeInTheDocument();
  });

  it('asks for cuisine before pantry items and filters the live recipe list', async () => {
    const user = userEvent.setup();
    render(<PantryPath />);
    expect(
      screen.getByRole('heading', { name: 'What kind of cuisine sounds good today?' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Turkish' }));
    await user.click(screen.getByRole('button', { name: 'Continue to my pantry' }));
    expect(screen.getByRole('heading', { name: 'First, a little protein.' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Best matches 1/ })).toBeInTheDocument();
  });

  it('opens dish details from a result card', async () => {
    const user = userEvent.setup();
    render(<PantryPath />);
    await user.click(screen.getByRole('button', { name: 'Show me every cuisine' }));
    await user.click(
      within(screen.getByRole('article', { name: 'Egg garden bowl' })).getByRole('button', {
        name: 'More about this dish',
      }),
    );
    expect(screen.getByRole('dialog', { name: 'Egg garden bowl' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Egg garden bowl dish' })).toBeInTheDocument();
    expect(screen.getByText('What you’ll need')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close recipe details' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('stops manually, preserves moods on undo, and resets the flow', async () => {
    const user = userEvent.setup();
    render(<PantryPath />);
    await skipCategories(user);
    await user.keyboard('s');
    await user.click(screen.getByRole('button', { name: 'Spicy' }));
    await user.click(screen.getByRole('button', { name: /Show me what/ }));
    expect(screen.getByText('How many questions did it take?')).toBeInTheDocument();
    expect(screen.getByText('Just one little question.')).toBeInTheDocument();
    await user.keyboard('n');
    expect(screen.getByText('Just one little question.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo last answer' }));
    expect(screen.getByText(/0 answered/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Spicy' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: /Show me what/ }));
    await user.click(screen.getByRole('button', { name: 'Start over' }));
    expect(
      screen.getByRole('heading', { name: 'What kind of cuisine sounds good today?' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Spicy' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('ignores held or modified shortcuts and supports dark/light mode', async () => {
    const user = userEvent.setup();
    render(<PantryPath />);
    await user.click(screen.getByRole('button', { name: 'Switch to light mode' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    await user.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    await skipCategories(user);
    fireEvent.keyDown(window, { key: 'n', repeat: true });
    fireEvent.keyDown(window, { key: 'n', ctrlKey: true });
    expect(screen.getByText(/0 answered/)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Best matches/ }));
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: /One ingredient away/ })).toHaveFocus();
    expect(screen.getByRole('tab', { name: /One ingredient away/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});
