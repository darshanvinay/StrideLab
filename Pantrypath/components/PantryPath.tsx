'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChefHat,
  ChevronRight,
  Clock3,
  CookingPot,
  Egg,
  Flame,
  Leaf,
  Moon,
  Plus,
  RotateCcw,
  SkipForward,
  Sparkles,
  Sprout,
  Sun,
  Undo2,
  Wheat,
  X,
  Zap,
} from 'lucide-react';
import recipeData from '../data/recipes.json';
import ingredientData from '../data/ingredients.json';
import recipeMetaData from '../data/recipe-meta.json';
import substitutionData from '../data/substitutions.json';
import { createRecipeEngine, getViable } from '../lib/recipes';
import type { Recipe, State, Substitution } from '../lib/types';

const RECIPES = recipeData as Recipe[];
type RecipeMeta = {
  cuisine: string;
  category: string;
  image: string;
  description?: string;
  steps?: string[];
};
const RECIPE_META = recipeMetaData as Record<string, RecipeMeta>;
const STAPLES = new Set(ingredientData.filter((i) => i.isStaple).map((i) => i.id));
const ENGINE = createRecipeEngine(ingredientData, substitutionData as Substitution[]);
const STRONG_CANDIDATE_LIMIT = 5;
const QUICK_MINUTES = 30;
const label = (id: string) => id.replaceAll('-', ' ').replace(/^./, (c) => c.toUpperCase());

// UI grouping includes legumes with proteins and potatoes with carbs; ingredient IDs stay intact.
const GROUPS = [
  {
    name: 'Proteins',
    title: 'First, a little protein.',
    subtitle: 'What do you have in the fridge or cupboard?',
    icon: Egg,
    categories: ['protein', 'legume'],
    extra: ['chorizo', 'mussels', 'squid', 'raw-tiger-prawns'],
    exclude: [] as string[],
  },
  {
    name: 'Veg',
    title: 'Make room for the veg.',
    subtitle: 'Fresh, frozen, or tucked in the back of the fridge.',
    icon: Sprout,
    categories: ['vegetable'],
    extra: ['beetroot', 'cucumber', 'mushrooms', 'pumpkin', 'sweetcorn'],
    exclude: ['potato', 'red-pepper-flakes', 'red-pepper-paste', 'sprinkling-black-pepper'],
  },
  {
    name: 'Carbs',
    title: 'Something to bring it together.',
    subtitle: 'A little rice, bread, or something comforting?',
    icon: Wheat,
    categories: ['grain'],
    extra: ['potato', 'filo-pastry', 'grits', 'dried-white-corn'],
    exclude: ['rice-wine'],
  },
];
const FREQUENCY = new Map(
  ingredientData.map((i) => [i.id, RECIPES.filter((r) => r.required.includes(i.id)).length]),
);
const CATEGORY_OPTIONS = GROUPS.map((group) =>
  ingredientData
    .filter(
      (i) =>
        !i.isStaple &&
        !group.exclude.includes(i.id) &&
        (group.categories.includes(i.category) || group.extra.includes(i.id)),
    )
    .sort(
      (a, b) => (FREQUENCY.get(b.id) ?? 0) - (FREQUENCY.get(a.id) ?? 0) || a.id.localeCompare(b.id),
    ),
);

const MOODS = [
  { label: 'Light', dimension: 'heaviness', value: 0, icon: Leaf },
  { label: 'Hearty', dimension: 'heaviness', value: 3, icon: CookingPot },
  { label: 'Spicy', dimension: 'spice', value: 3, icon: Flame },
  { label: 'Quick', dimension: 'time', value: QUICK_MINUTES, icon: Zap },
  { label: 'Low-effort', dimension: 'effort', value: 0, icon: ChefHat },
] as const;

type Answer = 'yes' | 'no' | 'skip';
type Snapshot = {
  have: Set<string>;
  haveNot: Set<string>;
  asked: Set<string>;
  ingredient: string;
  answer: Answer;
};
type Session = {
  pantry: State;
  stage: 'cuisine' | 'categories' | 'questions' | 'results';
  category: number;
  cuisine: string | null;
  history: Snapshot[];
};
const freshSession = (): Session => ({
  pantry: { have: new Set(), haveNot: new Set(), asked: new Set(), mood: {} },
  stage: 'cuisine',
  category: 0,
  cuisine: null,
  history: [],
});
const CUISINES = [...new Set(Object.values(RECIPE_META).map((meta) => meta.cuisine))].sort();

// New catalog metadata is keyed by stable recipe ID; title fallback keeps the development sample usable.
const metaFor = (recipe: Recipe): RecipeMeta | undefined =>
  RECIPE_META[recipe.id] ?? RECIPE_META[recipe.title];

function missingIngredients(recipe: Recipe, state: State): string[] {
  return [...new Set(recipe.required)].filter((id) => !STAPLES.has(id) && !state.have.has(id));
}

function ranked(recipes: readonly Recipe[], state: State): Recipe[] {
  return [...recipes].sort((a, b) => {
    // The unchanged core score ignores time. Quick uses a UI-only shortest-time sort.
    const timeOrder = state.mood.time === undefined ? 0 : a.minutes - b.minutes;
    return timeOrder || ENGINE.score(b, state) - ENGINE.score(a, state) || a.id.localeCompare(b.id);
  });
}

function RecipeCard({
  recipe,
  state,
  rank,
  substitutions,
  onMoreInfo,
}: {
  recipe: Recipe;
  state: State;
  rank: number;
  substitutions?: Substitution[];
  onMoreInfo: (recipe: Recipe) => void;
}) {
  const missing = missingIngredients(recipe, state);
  const meta = metaFor(recipe);
  return (
    <article className="recipe-card" aria-label={recipe.title}>
      {meta && <img className="recipe-image" src={meta.image} alt="" loading="lazy" />}
      <div className={`recipe-number ${missing.length === 0 ? 'ready' : ''}`} aria-hidden="true">
        {missing.length === 0 ? <Check size={20} /> : String(rank).padStart(2, '0')}
      </div>
      <div className="recipe-content">
        <h3>{recipe.title}</h3>
        <div className="recipe-meta">
          <span>
            <Clock3 size={13} aria-hidden="true" />
            {recipe.minutes} min
          </span>
          <span className={missing.length === 0 ? 'ready-text' : ''}>
            {missing.length === 0
              ? 'You have everything'
              : `${missing.length} ingredient${missing.length === 1 ? '' : 's'} missing`}
          </span>
        </div>
        <button className="recipe-info-button" onClick={() => onMoreInfo(recipe)}>
          More about this dish <ChevronRight size={14} />
        </button>
        {substitutions !== undefined && (
          <div className="swap-details">
            <p>
              Missing <strong>{label(missing[0]).toLowerCase()}</strong>
            </p>
            {substitutions.length > 0 ? (
              substitutions.map((swap, index) => (
                <div className="swap" key={`${swap.from}-${index}`}>
                  <Sparkles size={14} aria-hidden="true" />
                  <div>
                    <strong>Try {swap.to.map((id) => label(id).toLowerCase()).join(' + ')}</strong>
                    {swap.note && <p>{swap.note}</p>}
                  </div>
                </div>
              ))
            ) : (
              <p className="muted">No swap from your current pantry yet.</p>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export default function PantryPath() {
  const [session, setSession] = useState<Session>(freshSession);
  const [tab, setTab] = useState<'matches' | 'one-away'>('matches');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [detailRecipe, setDetailRecipe] = useState<Recipe | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { pantry, stage, category, history } = session;
  const cuisineRecipes = useMemo(
    () =>
      session.cuisine === null
        ? RECIPES
        : RECIPES.filter((recipe) => metaFor(recipe)?.cuisine === session.cuisine),
    [session.cuisine],
  );
  const viable = useMemo(() => getViable(cuisineRecipes, pantry), [cuisineRecipes, pantry]);
  const question = useMemo(() => ENGINE.nextQuestion(viable, {}, pantry), [viable, pantry]);
  // The core exposes viability, not a strength threshold: use <=5 viable candidates as the stopping rule.
  const finished =
    stage === 'results' ||
    (stage === 'questions' && (viable.length <= STRONG_CANDIDATE_LIMIT || question === null));
  const asking = stage === 'questions' && !finished && question !== null;
  const matches = useMemo(() => ranked(viable, pantry), [viable, pantry]);
  // Include ruled-out recipes here: a single confirmed absence can still have an owned substitute.
  const nearby = useMemo(() => {
    // Only show a one-away recipe when a usable swap exists; otherwise it cannot be acted on.
    const entries = ENGINE.oneAway(cuisineRecipes, pantry).filter(
      (entry) => entry.substitutions.length > 0,
    );
    const byId = new Map(entries.map((entry) => [entry.recipe.id, entry]));
    return ranked(
      entries.map((entry) => entry.recipe),
      pantry,
    ).map((recipe) => byId.get(recipe.id)!);
  }, [cuisineRecipes, pantry]);
  const readyCount = viable.filter(
    (recipe) => missingIngredients(recipe, pantry).length === 0,
  ).length;
  const currentGroup = GROUPS[category];
  const GroupIcon = currentGroup.icon;
  const focusKey =
    stage === 'cuisine'
      ? 'cuisine'
      : stage === 'categories'
        ? `category-${category}`
        : finished
          ? 'results'
          : `question-${question}`;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [focusKey]);

  const answer = useCallback(
    (value: Answer) => {
      if (!asking || question === null) return;
      setSession((previous) => {
        // A rapid second click on an old card cannot answer the next ingredient accidentally.
        if (previous.pantry.asked.has(question)) return previous;
        const have = new Set(previous.pantry.have);
        const haveNot = new Set(previous.pantry.haveNot);
        const asked = new Set(previous.pantry.asked);
        asked.add(question);
        if (value === 'yes') {
          have.add(question);
          haveNot.delete(question);
        }
        if (value === 'no') {
          haveNot.add(question);
          have.delete(question);
        }
        return {
          ...previous,
          pantry: { ...previous.pantry, have, haveNot, asked },
          history: [
            ...previous.history,
            {
              have: previous.pantry.have,
              haveNot: previous.pantry.haveNot,
              asked: previous.pantry.asked,
              ingredient: question,
              answer: value,
            },
          ],
        };
      });
    },
    [asking, question],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        target?.closest('input, textarea, select, [contenteditable="true"]')
      )
        return;
      const answers: Record<string, Answer> = { y: 'yes', n: 'no', s: 'skip' };
      const response = answers[event.key.toLowerCase()];
      if (asking && response) {
        event.preventDefault();
        answer(response);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [answer, asking]);

  function toggleIngredient(id: string) {
    setSession((previous) => {
      const have = new Set(previous.pantry.have);
      if (have.has(id)) have.delete(id);
      else have.add(id);
      // An unselected category chip stays unknown; it never enters haveNot or asked.
      return { ...previous, pantry: { ...previous.pantry, have } };
    });
  }

  function toggleMood(mood: (typeof MOODS)[number]) {
    setSession((previous) => {
      const nextMood = { ...previous.pantry.mood };
      if (nextMood[mood.dimension] === mood.value) delete nextMood[mood.dimension];
      else nextMood[mood.dimension] = mood.value;
      return { ...previous, pantry: { ...previous.pantry, mood: nextMood } };
    });
  }

  function undo() {
    setSession((previous) => {
      const last = previous.history.at(-1);
      if (!last) return previous;
      // Undo restores ingredient knowledge and question count, preserving current mood choices.
      return {
        ...previous,
        stage: 'questions',
        history: previous.history.slice(0, -1),
        pantry: { ...previous.pantry, have: last.have, haveNot: last.haveNot, asked: last.asked },
      };
    });
  }

  function restart() {
    setSession(freshSession());
    setTab('matches');
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to pantry finder
      </a>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="PantryPath home">
          <span className="brand-mark">
            <Sprout size={23} strokeWidth={1.8} />
          </span>
          Pantry<span>Path</span>
          <span className="brand-dot">.</span>
        </Link>
        <div className="header-right">
          <span className="header-note">A little less waste. A little more dinner.</span>
          <button
            className="icon-button"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
          </button>
        </div>
      </header>

      <main id="main">
        <section className="intro" aria-labelledby="page-title">
          <div>
            <p className="eyebrow">
              <span className="status-dot" /> YOUR PANTRY. YOUR POSSIBILITIES.
            </p>
            <h1 id="page-title">
              Dinner is closer <br />
              than <em>you think.</em>
            </h1>
            <p className="intro-copy">
              Start with what you have. We’ll help you find what to make.
            </p>
          </div>
          <div className="intro-note" aria-hidden="true">
            <span className="hand-drawn-arrow">↙</span>
            <p>
              No shopping list.
              <br />
              Just a little inspiration.
            </p>
          </div>
        </section>

        <div className="workspace">
          <section className="finder-column" aria-label="Find your dinner">
            <div className="flow-label">
              <span className="mini-number">01</span>
              <span>
                {stage === 'cuisine'
                  ? 'SET THE TABLE'
                  : stage === 'categories'
                    ? 'A QUICK PANTRY CHECK'
                    : finished
                      ? 'YOUR DINNER, DISCOVERED'
                      : 'LET’S NARROW IT DOWN'}
              </span>
              <span className="flow-line" />
            </div>
            <div className="finder-card">
              {stage === 'cuisine' ? (
                <div className="cuisine-content">
                  <span className="section-icon">
                    <CookingPot size={26} strokeWidth={1.5} />
                  </span>
                  <p className="eyebrow">A LITTLE DIRECTION</p>
                  <h2 ref={headingRef} tabIndex={-1}>
                    What kind of cuisine sounds good today?
                  </h2>
                  <p>
                    Pick a cuisine to shape your recommendations. You can keep it open if you’re
                    feeling flexible.
                  </p>
                  <div className="cuisine-chips" role="group" aria-label="Choose a cuisine">
                    {CUISINES.map((cuisine) => (
                      <button
                        key={cuisine}
                        className={`ingredient-chip ${session.cuisine === cuisine ? 'selected' : ''}`}
                        aria-pressed={session.cuisine === cuisine}
                        onClick={() =>
                          setSession((previous) => ({
                            ...previous,
                            cuisine: previous.cuisine === cuisine ? null : cuisine,
                          }))
                        }
                      >
                        {cuisine}
                      </button>
                    ))}
                  </div>
                  <div className="category-actions">
                    <button
                      className="primary-button"
                      onClick={() =>
                        setSession((previous) => ({ ...previous, stage: 'categories' }))
                      }
                    >
                      Continue to my pantry
                      <ArrowRight size={18} />
                    </button>
                  </div>
                  <button
                    className="text-button skip-category"
                    onClick={() =>
                      setSession((previous) => ({
                        ...previous,
                        cuisine: null,
                        stage: 'categories',
                      }))
                    }
                  >
                    Show me every cuisine
                  </button>
                </div>
              ) : stage === 'categories' ? (
                <>
                  <nav aria-label="Pantry categories">
                    <ol className="stepper">
                      {GROUPS.map((group, index) => (
                        <li
                          key={group.name}
                          className={
                            index === category ? 'current' : index < category ? 'complete' : ''
                          }
                          aria-current={index === category ? 'step' : undefined}
                        >
                          <span>{index < category ? <Check size={12} /> : index + 1}</span>
                          {group.name}
                          {index < 2 && <ChevronRight size={13} className="step-chevron" />}
                        </li>
                      ))}
                    </ol>
                  </nav>
                  <div className="category-heading">
                    <span className="section-icon">
                      <GroupIcon size={26} strokeWidth={1.5} />
                    </span>
                    <p className="eyebrow">STEP {category + 1} OF 3</p>
                    <h2 ref={headingRef} tabIndex={-1}>
                      {currentGroup.title}
                    </h2>
                    <p>{currentGroup.subtitle}</p>
                  </div>
                  <div
                    className="ingredient-chips"
                    role="group"
                    aria-label={`Select ${currentGroup.name.toLowerCase()} you have`}
                  >
                    {CATEGORY_OPTIONS[category].map((ingredient) => (
                      <button
                        key={ingredient.id}
                        className={`ingredient-chip ${pantry.have.has(ingredient.id) ? 'selected' : ''}`}
                        aria-pressed={pantry.have.has(ingredient.id)}
                        onClick={() => toggleIngredient(ingredient.id)}
                      >
                        {pantry.have.has(ingredient.id) ? <Check size={15} /> : <Plus size={15} />}
                        {label(ingredient.id)}
                      </button>
                    ))}
                  </div>
                  <p className="selection-hint">
                    Pick what you remember. Anything else stays a maybe.
                  </p>
                  <div className="category-actions">
                    {category > 0 && (
                      <button
                        className="back-button"
                        aria-label="Previous category"
                        onClick={() =>
                          setSession((previous) => ({
                            ...previous,
                            category: previous.category - 1,
                          }))
                        }
                      >
                        <ArrowLeft size={19} />
                      </button>
                    )}
                    <button
                      className="primary-button"
                      onClick={() =>
                        setSession((previous) =>
                          previous.category < GROUPS.length - 1
                            ? { ...previous, category: previous.category + 1 }
                            : { ...previous, stage: 'questions' },
                        )
                      }
                    >
                      {category < 2
                        ? `Next up: ${GROUPS[category + 1].name.toLowerCase()}`
                        : 'Find my dinner'}
                      <ArrowRight size={18} />
                    </button>
                  </div>
                  <button
                    className="text-button skip-category"
                    onClick={() =>
                      setSession((previous) =>
                        previous.category < 2
                          ? { ...previous, category: previous.category + 1 }
                          : { ...previous, stage: 'questions' },
                      )
                    }
                  >
                    Skip this step
                  </button>
                </>
              ) : finished ? (
                <div className="finished-content">
                  <span className="finished-icon">
                    <CookingPot size={40} strokeWidth={1.4} />
                  </span>
                  <p className="eyebrow">A LITTLE PANTRY MAGIC</p>
                  <h2 ref={headingRef} tabIndex={-1}>
                    {viable.length === 0
                      ? 'A fresh direction?'
                      : readyCount > 0
                        ? 'You’ve got dinner.'
                        : 'Your possibilities, plated.'}
                  </h2>
                  <p>
                    {viable.length === 0
                      ? 'None of these recipes match every answer. Undo your last answer or check the one-ingredient-away tab.'
                      : readyCount > 0
                        ? `${readyCount} recipe${readyCount === 1 ? '' : 's'} with all the essentials in your pantry. See what sounds good.`
                        : 'Here’s your shortlist. A missing ingredient may just be something we haven’t asked about yet.'}
                  </p>
                  <div className="question-count">
                    <span>{history.length}</span>
                    <div>
                      <strong>How many questions did it take?</strong>
                      <p>
                        {history.length === 1
                          ? 'Just one little question.'
                          : `${history.length} questions, a little closer to dinner.`}
                      </p>
                    </div>
                  </div>
                  <div className="finish-actions">
                    <button
                      className="secondary-button"
                      onClick={undo}
                      disabled={history.length === 0}
                    >
                      <Undo2 size={16} />
                      Undo last answer
                    </button>
                    <button className="text-button" onClick={restart}>
                      <RotateCcw size={15} />
                      Start over
                    </button>
                  </div>
                </div>
              ) : (
                <div className="question-content">
                  <div className="question-topline">
                    <p className="eyebrow">ONE LITTLE QUESTION</p>
                    <span className="question-index">
                      {String(history.length + 1).padStart(2, '0')}
                    </span>
                  </div>
                  <div className="ingredient-visual" aria-hidden="true">
                    <span className="orbit orbit-one" />
                    <span className="orbit orbit-two" />
                    <Sprout size={49} strokeWidth={1.2} />
                    <span className="tiny-spark">
                      <Sparkles size={17} />
                    </span>
                  </div>
                  <p className="question-prompt">Have a look in your pantry…</p>
                  <h2 ref={headingRef} tabIndex={-1}>
                    Do you have <em>{label(question!).toLowerCase()}?</em>
                  </h2>
                  <p className="question-subtitle">A little yes or no helps us find your dinner.</p>
                  <div className="answer-buttons">
                    <button
                      className="answer-button answer-yes"
                      onClick={() => answer('yes')}
                      aria-keyshortcuts="Y"
                    >
                      <Check size={22} />
                      <span>Yes</span>
                      <kbd aria-hidden="true">Y</kbd>
                    </button>
                    <button
                      className="answer-button answer-no"
                      onClick={() => answer('no')}
                      aria-keyshortcuts="N"
                    >
                      <X size={22} />
                      <span>No</span>
                      <kbd aria-hidden="true">N</kbd>
                    </button>
                    <button
                      className="answer-button answer-skip"
                      onClick={() => answer('skip')}
                      aria-keyshortcuts="S"
                    >
                      <SkipForward size={20} />
                      <span>Skip</span>
                      <kbd aria-hidden="true">S</kbd>
                    </button>
                  </div>
                  <div className="question-footer">
                    <button className="text-button" onClick={undo} disabled={history.length === 0}>
                      <Undo2 size={15} />
                      Undo
                    </button>
                    <span>
                      {history.length} answered <span aria-hidden="true">·</span> {pantry.have.size}{' '}
                      in your pantry
                    </span>
                  </div>
                </div>
              )}
            </div>

            {stage !== 'cuisine' && !finished && (
              <button
                className="show-results"
                onClick={() => setSession((previous) => ({ ...previous, stage: 'results' }))}
              >
                Show me what I’ve got
                <ArrowRight size={17} />
              </button>
            )}
            <div className="pantry-note">
              <span className="pantry-note-icon">
                <Leaf size={17} />
              </span>
              <p>
                <strong>The basics are on us.</strong> We assume you have staples like salt, pepper,
                oil, and butter.
              </p>
            </div>
          </section>

          <aside className="results-column" aria-label="Recipe results">
            <div className="flow-label">
              <span className="mini-number">02</span>
              <span>FOLLOW YOUR APPETITE</span>
              <span className="flow-line" />
            </div>
            <section className="mood-section" aria-labelledby="mood-title">
              <div className="mood-header">
                <h2 id="mood-title">What’s the mood?</h2>
                <span>Optional, always changeable</span>
              </div>
              <div className="mood-chips" role="group" aria-label="Meal mood">
                {MOODS.map((mood) => {
                  const Icon = mood.icon;
                  const selected = pantry.mood[mood.dimension] === mood.value;
                  return (
                    <button
                      key={mood.label}
                      className={`mood-chip ${selected ? 'selected' : ''}`}
                      aria-pressed={selected}
                      onClick={() => toggleMood(mood)}
                    >
                      <Icon size={15} strokeWidth={1.7} />
                      {mood.label}
                    </button>
                  );
                })}
              </div>
            </section>
            <section className="results-panel" aria-labelledby="results-title">
              <div className="results-heading">
                <div>
                  <p className="eyebrow">GOOD THINGS IN THE MAKING</p>
                  <h2 id="results-title">{finished ? 'Your shortlist' : 'On the menu'}</h2>
                </div>
                <span className="live-badge">
                  <span className="status-dot" />
                  LIVE
                </span>
              </div>
              <div className="results-tabs" role="tablist" aria-label="Recipe view">
                <button
                  id="matches-tab"
                  role="tab"
                  aria-selected={tab === 'matches'}
                  aria-controls="matches-panel"
                  tabIndex={tab === 'matches' ? 0 : -1}
                  onClick={() => setTab('matches')}
                  onKeyDown={(event) => {
                    if (['ArrowRight', 'ArrowLeft', 'End'].includes(event.key)) {
                      event.preventDefault();
                      setTab('one-away');
                      document.getElementById('one-away-tab')?.focus();
                    }
                  }}
                >
                  Best matches <span>{matches.length}</span>
                </button>
                <button
                  id="one-away-tab"
                  role="tab"
                  aria-selected={tab === 'one-away'}
                  aria-controls="one-away-panel"
                  tabIndex={tab === 'one-away' ? 0 : -1}
                  onClick={() => setTab('one-away')}
                  onKeyDown={(event) => {
                    if (['ArrowRight', 'ArrowLeft', 'Home'].includes(event.key)) {
                      event.preventDefault();
                      setTab('matches');
                      document.getElementById('matches-tab')?.focus();
                    }
                  }}
                >
                  One ingredient away <span>{nearby.length}</span>
                </button>
              </div>
              <p className="sr-only" role="status" aria-live="polite">
                {matches.length} viable recipes. {readyCount} ready to make. {nearby.length} one
                ingredient away. {history.length} questions answered.
              </p>
              <div
                id={tab === 'matches' ? 'matches-panel' : 'one-away-panel'}
                role="tabpanel"
                aria-labelledby={tab === 'matches' ? 'matches-tab' : 'one-away-tab'}
                tabIndex={0}
                className="recipe-list"
              >
                {tab === 'matches' ? (
                  matches.length > 0 ? (
                    matches.map((recipe, index) => (
                      <RecipeCard
                        key={recipe.id}
                        recipe={recipe}
                        state={pantry}
                        rank={index + 1}
                        onMoreInfo={setDetailRecipe}
                      />
                    ))
                  ) : (
                    <div className="empty-state">
                      <CookingPot size={30} />
                      <h3>No matches just yet.</h3>
                      <p>Try undoing an answer, or see what’s one ingredient away.</p>
                    </div>
                  )
                ) : nearby.length > 0 ? (
                  nearby.map((entry, index) => (
                    <RecipeCard
                      key={entry.recipe.id}
                      recipe={entry.recipe}
                      state={pantry}
                      rank={index + 1}
                      substitutions={entry.substitutions}
                      onMoreInfo={setDetailRecipe}
                    />
                  ))
                ) : (
                  <div className="empty-state">
                    <Wheat size={30} />
                    <h3>Useful swaps appear here.</h3>
                    <p>
                      We only show recipes when a missing ingredient has a substitute you already
                      have.
                    </p>
                  </div>
                )}
              </div>
              <div className="results-footnote">
                <Sparkles size={13} />
                <span>
                  {pantry.mood.time !== undefined
                    ? 'Quick mood · shortest cooking time first'
                    : 'A little more you tell us, a little better the fit.'}
                </span>
              </div>
            </section>
            <p className="time-note">
              Cooking times are estimates. Missing means not yet confirmed in your pantry.
            </p>
          </aside>
        </div>
      </main>
      {detailRecipe && (
        <div
          className="recipe-dialog-backdrop"
          role="presentation"
          onMouseDown={() => setDetailRecipe(null)}
        >
          <section
            className="recipe-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="recipe-dialog-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button
              className="dialog-close"
              onClick={() => setDetailRecipe(null)}
              aria-label="Close recipe details"
            >
              <X size={19} />
            </button>
            {metaFor(detailRecipe) && (
              <img
                className="dialog-image"
                src={metaFor(detailRecipe)?.image}
                alt={`${detailRecipe.title} dish`}
              />
            )}
            <div className="dialog-content">
              <p className="eyebrow">
                {metaFor(detailRecipe)?.cuisine ?? 'PantryPath'} ·{' '}
                {metaFor(detailRecipe)?.category ?? 'Recipe'}
              </p>
              <h2 id="recipe-dialog-title">{detailRecipe.title}</h2>
              <p className="dialog-summary">
                {detailRecipe.minutes} minutes ·{' '}
                {detailRecipe.spice === 0 ? 'mild' : `${detailRecipe.spice}/3 spice`} ·{' '}
                {detailRecipe.heaviness === 0 ? 'light' : `${detailRecipe.heaviness}/3 hearty`}
              </p>
              {metaFor(detailRecipe)?.description && (
                <p className="dialog-summary">{metaFor(detailRecipe)?.description}</p>
              )}
              <h3>What you’ll need</h3>
              <ul className="detail-ingredients">
                {[...new Set(detailRecipe.required)].map((id) => (
                  <li key={id} className={STAPLES.has(id) || pantry.have.has(id) ? 'owned' : ''}>
                    {STAPLES.has(id) || pantry.have.has(id) ? (
                      <Check size={14} />
                    ) : (
                      <Plus size={14} />
                    )}
                    {label(id)}
                  </li>
                ))}
              </ul>
              {metaFor(detailRecipe)?.steps?.length ? (
                <>
                  <h3>Method</h3>
                  <ol className="detail-ingredients">
                    {metaFor(detailRecipe)?.steps?.map((step, index) => (
                      <li key={index}>{step}</li>
                    ))}
                  </ol>
                </>
              ) : null}
            </div>
          </section>
        </div>
      )}
      <footer className="site-footer">
        <span>Good food. Less guesswork.</span>
        <span>
          Made for the ingredients you already have.
          <Sprout size={15} />
        </span>
      </footer>
    </div>
  );
}
