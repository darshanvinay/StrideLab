'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  CookingPot,
  Leaf,
  LoaderCircle,
  Plus,
  RotateCcw,
  Search,
  SkipForward,
  Sparkles,
  Sprout,
  Undo2,
  X,
} from 'lucide-react';
import type { DiscoveryCard, DiscoveryInput, DiscoveryResponse } from '../lib/discovery';
import { ingredientProgress, matchDelta } from '../lib/discovery-feedback';
import { isPickerIngredient } from '../lib/ingredients';
import type { Ingredient } from '../lib/types';
import { useDiscovery } from '../lib/use-discovery';
import ThemeToggle from './ThemeToggle';

const MOODS = [
  { label: 'Light', dimension: 'heaviness', value: 0 },
  { label: 'Hearty', dimension: 'heaviness', value: 3 },
  { label: 'Spicy', dimension: 'spice', value: 3 },
  { label: 'Quick', dimension: 'time', value: 30 },
  { label: 'Low-effort', dimension: 'effort', value: 0 },
] as const;
const PANTRY_STAGES = [
  { key: 'protein', name: 'Proteins', title: 'Which proteins do you have?', category: 'protein' },
  {
    key: 'starch',
    name: 'Grains & starches',
    title: 'Which grains or starches do you have?',
    category: 'starch',
  },
  {
    key: 'vegetable',
    name: 'Vegetables',
    title: 'Which vegetables do you have?',
    category: 'vegetable',
  },
  {
    key: 'pantry',
    name: 'Pantry & spices',
    title: 'What seasonings and pantry staples do you have?',
    category: 'pantry',
  },
] as const;
type Stage = 'cuisine' | 'protein' | 'starch' | 'vegetable' | 'pantry' | 'adaptive' | 'results';
type Answer = 'yes' | 'no' | 'skip';
type AnswerHistory = { id: string; answer: Answer; hadHave: boolean; hadHaveNot: boolean };
type DetailIngredient = { id: string; name: string; isRequired: boolean; quantity?: string };
type RecipeDetail = DiscoveryCard & {
  description?: string;
  instructions?: string[];
  ingredients: DetailIngredient[];
  sourceUrl?: string;
};
type FlowState = {
  have: string[];
  selected: string[];
  haveNot: string[];
  asked: string[];
  history: AnswerHistory[];
  cuisine: string | null;
  mood: DiscoveryInput['mood'];
  showShop: boolean;
  stage: Stage;
  maxStage: number;
  page: number;
  pageSize: number;
};
type Action =
  | { type: 'restore'; state: FlowState }
  | { type: 'stage'; stage: Stage }
  | { type: 'cuisine'; cuisine: string | null }
  | { type: 'toggleIngredient' | 'removeIngredient'; id: string }
  | { type: 'addIngredients'; ids: string[] }
  | { type: 'mood'; dimension: keyof DiscoveryInput['mood']; value: number }
  | { type: 'answer'; id: string; answer: Answer }
  | { type: 'undo' | 'relax' | 'restart' | 'toggleShop' | 'loadMore' }
  | { type: 'page'; page: number };

const STAGE_ORDER: Stage[] = [
  'cuisine',
  'protein',
  'starch',
  'vegetable',
  'pantry',
  'adaptive',
  'results',
];
const STORAGE_KEY = 'pantrypath-discovery-v2';
const NUMBER_FORMAT = new Intl.NumberFormat('en-US');
const initialState: FlowState = {
  have: [],
  selected: [],
  haveNot: [],
  asked: [],
  history: [],
  cuisine: null,
  mood: {},
  showShop: false,
  stage: 'cuisine',
  maxStage: 0,
  page: 0,
  pageSize: 10,
};
const addUnique = (items: string[], value: string) =>
  items.includes(value) ? items : [...items, value];
const without = (items: string[], value: string) => items.filter((item) => item !== value);
const fallbackLabel = (id: string) =>
  id
    .replaceAll('_', ' ')
    .replaceAll('-', ' ')
    .replace(/^./, (value) => value.toUpperCase());

function discoveryReducer(state: FlowState, action: Action): FlowState {
  if (action.type === 'restore') return action.state;
  if (action.type === 'restart') return initialState;
  if (action.type === 'stage') {
    const index = STAGE_ORDER.indexOf(action.stage);
    return { ...state, stage: action.stage, maxStage: Math.max(state.maxStage, index), page: 0 };
  }
  if (action.type === 'cuisine') return { ...state, cuisine: action.cuisine, page: 0 };
  if (action.type === 'toggleIngredient') {
    const removing = state.selected.includes(action.id);
    return {
      ...state,
      selected: removing
        ? without(state.selected, action.id)
        : addUnique(state.selected, action.id),
      have: removing ? without(state.have, action.id) : addUnique(state.have, action.id),
      haveNot: removing ? addUnique(state.haveNot, action.id) : without(state.haveNot, action.id),
      page: 0,
      pageSize: 10,
    };
  }
  if (action.type === 'addIngredients')
    return {
      ...state,
      have: [...new Set([...state.have, ...action.ids])],
      selected: [...new Set([...state.selected, ...action.ids])],
      haveNot: state.haveNot.filter((id) => !action.ids.includes(id)),
      page: 0,
    };
  if (action.type === 'removeIngredient')
    return {
      ...state,
      selected: without(state.selected, action.id),
      have: without(state.have, action.id),
      page: 0,
      pageSize: 10,
    };
  if (action.type === 'mood')
    return {
      ...state,
      page: 0,
      mood: {
        ...state.mood,
        [action.dimension]:
          state.mood[action.dimension] === action.value ? undefined : action.value,
      },
    };
  if (action.type === 'answer') {
    if (state.asked.includes(action.id)) return state;
    return {
      ...state,
      page: 0,
      history: [
        ...state.history,
        {
          id: action.id,
          answer: action.answer,
          hadHave: state.have.includes(action.id),
          hadHaveNot: state.haveNot.includes(action.id),
        },
      ],
      asked: [...state.asked, action.id],
      have:
        action.answer === 'yes'
          ? addUnique(state.have, action.id)
          : action.answer === 'no'
            ? without(state.have, action.id)
            : state.have,
      haveNot:
        action.answer === 'no'
          ? addUnique(state.haveNot, action.id)
          : action.answer === 'yes'
            ? without(state.haveNot, action.id)
            : state.haveNot,
    };
  }
  if (action.type === 'undo') {
    const previous = state.history.at(-1);
    if (!previous) return state;
    return {
      ...state,
      stage: 'adaptive',
      page: 0,
      history: state.history.slice(0, -1),
      asked: without(state.asked, previous.id),
      have: previous.hadHave
        ? addUnique(state.have, previous.id)
        : without(state.have, previous.id),
      haveNot: previous.hadHaveNot
        ? addUnique(state.haveNot, previous.id)
        : without(state.haveNot, previous.id),
    };
  }
  if (action.type === 'relax') {
    const rejected = new Set(state.haveNot);
    return {
      ...state,
      haveNot: [],
      asked: state.asked.filter((id) => !rejected.has(id)),
      history: state.history.filter((item) => item.answer !== 'no'),
      page: 0,
      stage: 'adaptive',
    };
  }
  if (action.type === 'toggleShop')
    return { ...state, showShop: !state.showShop, page: 0, pageSize: 10 };
  if (action.type === 'loadMore') return { ...state, pageSize: Math.min(20, state.pageSize + 10) };
  if (action.type === 'page') return { ...state, page: Math.max(0, action.page) };
  return state;
}

function Photo({ src, alt, className }: { src?: string; alt: string; className: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? (
    <img className={className} src={src} alt={alt} onError={() => setFailed(true)} loading="lazy" />
  ) : (
    <div
      className={`${className} recipe-image-fallback`}
      role="img"
      aria-label={`${alt || 'Recipe'} image unavailable`}
    >
      <CookingPot size={24} />
    </div>
  );
}
function ErrorNotice({ stale, onRetry }: { stale: boolean; onRetry: () => void }) {
  return (
    <div className="error-notice" role="alert">
      <div>
        <strong>We couldn’t refresh your recipes.</strong>
        <p>
          {stale
            ? 'Your last results are still shown and may be out of date.'
            : 'Check your connection and try again.'}
        </p>
      </div>
      <button className="secondary-button" type="button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

export default function PantryPathDatabase({
  initialData,
  initialKey,
}: {
  initialData?: DiscoveryResponse;
  initialKey?: string;
}) {
  const [flow, dispatch] = useReducer(discoveryReducer, initialState);
  const [restored, setRestored] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);
  const answerQueue = useRef<Answer[]>([]);
  const [queuedAnswers, setQueuedAnswers] = useState(0);
  const appShellRef = useRef<HTMLDivElement>(null);
  const recipeOpenerRef = useRef<HTMLElement | null>(null);
  const [detail, setDetail] = useState<RecipeDetail | null>(null),
    [detailLoading, setDetailLoading] = useState(false),
    [detailError, setDetailError] = useState<string | null>(null);
  const [pantryOpen, setPantryOpen] = useState(false),
    [mobileMatchesOpen, setMobileMatchesOpen] = useState(false);

  // Storage is browser-only, so restoration intentionally happens after hydration.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      const restoredState = saved ? { ...initialState, ...JSON.parse(saved) } : initialState;
      const requested = new URLSearchParams(location.search).get('step') as Stage | null;
      dispatch({
        type: 'restore',
        state:
          requested && STAGE_ORDER.includes(requested)
            ? {
                ...restoredState,
                stage: requested,
                maxStage: Math.max(restoredState.maxStage, STAGE_ORDER.indexOf(requested)),
              }
            : restoredState,
      });
    } catch {
      /* A malformed session starts clean. */
    }
    setRestored(true);
  }, []);
  useEffect(() => {
    if (restored) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(flow));
  }, [flow, restored]);
  const input = useMemo<DiscoveryInput>(
    () => ({
      have: flow.have,
      selected: flow.selected,
      haveNot: flow.haveNot,
      asked: flow.asked,
      cuisine: flow.cuisine,
      mood: flow.mood,
      showShop: flow.showShop,
      page: flow.page,
      pageSize: flow.pageSize,
    }),
    [flow],
  );
  const { data, loading, error, retry, requestKey, settledKey } = useDiscovery(
    input,
    initialData,
    initialKey,
  );
  const dataCurrent = settledKey === requestKey;
  const stageIndex = STAGE_ORDER.indexOf(flow.stage),
    pantryStage = PANTRY_STAGES.find((item) => item.key === flow.stage),
    requestBusy = pendingQuestion !== null || loading,
    answering = requestBusy || Boolean(error);
  const ingredientMap = useMemo(
    () => new Map(data?.ingredients.map((item) => [item.id, item]) ?? []),
    [data?.ingredients],
  );
  const nameFor = useCallback(
    (id: string) => ingredientMap.get(id)?.name ?? fallbackLabel(id),
    [ingredientMap],
  );
  const staplesInitialized = useRef(false);
  useEffect(() => {
    if (!data || staplesInitialized.current || flow.have.length || flow.haveNot.length) return;
    staplesInitialized.current = true;
    dispatch({
      type: 'addIngredients',
      ids: data.ingredients.filter((item) => item.isStaple).map((item) => item.id),
    });
  }, [data, flow.have.length, flow.haveNot.length]);

  // The settled request unlocks the next question after its answer reaches the API.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => {
    if (pendingQuestion && settledKey === requestKey) {
      pendingRef.current = null;
      setPendingQuestion(null);
    }
  }, [pendingQuestion, requestKey, settledKey]);
  const commitAnswer = useCallback(
    (value: Answer) => {
      const id = data?.question;
      if (!id || pendingRef.current || loading || error || !dataCurrent || flow.asked.includes(id))
        return false;
      pendingRef.current = id;
      setPendingQuestion(id);
      dispatch({ type: 'answer', id, answer: value });
      return true;
    },
    [data?.question, dataCurrent, error, flow.asked, loading],
  );
  const answer = useCallback(
    (value: Answer) => {
      if (commitAnswer(value)) return;
      if (!error && answerQueue.current.length < 2) {
        answerQueue.current.push(value);
        setQueuedAnswers(answerQueue.current.length);
      }
    },
    [commitAnswer, error],
  );
  useEffect(() => {
    if (pendingQuestion || loading || error || !dataCurrent || !answerQueue.current.length) return;
    const next = answerQueue.current.shift();
    setQueuedAnswers(answerQueue.current.length);
    if (next) commitAnswer(next);
  }, [commitAnswer, dataCurrent, error, loading, pendingQuestion]);
  useEffect(() => {
    if (flow.stage !== 'adaptive') return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (target instanceof Element &&
          target.closest('input, textarea, select, [contenteditable="true"]'))
      )
        return;
      const key = event.key.toLowerCase();
      if (['y', 'n', 's'].includes(key)) {
        event.preventDefault();
        answer(key === 'y' ? 'yes' : key === 'n' ? 'no' : 'skip');
      }
      if ((key === 'z' || key === 'backspace') && flow.history.length && !requestBusy) {
        event.preventDefault();
        dispatch({ type: 'undo' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [answer, flow.history.length, flow.stage, requestBusy]);
  async function openRecipe(id: string) {
    recipeOpenerRef.current = document.activeElement as HTMLElement | null;
    setDetailError(null);
    setDetailLoading(true);
    try {
      const response = await fetch(`/api/recipes/${encodeURIComponent(id)}`);
      const body = (await response.json().catch(() => null)) as
        RecipeDetail | { error?: string } | null;
      if (!response.ok)
        throw new Error(
          body && 'error' in body ? body.error : 'Recipe details could not be loaded.',
        );
      const eligibility = data?.results.find((recipe) => recipe.id === id);
      setDetail({ ...(body as RecipeDetail), ...eligibility });
    } catch (reason) {
      setDetailError(
        reason instanceof Error ? reason.message : 'Recipe details could not be loaded.',
      );
    } finally {
      setDetailLoading(false);
    }
  }
  const closeRecipe = useCallback(() => {
    setDetail(null);
    setDetailError(null);
    requestAnimationFrame(() => recipeOpenerRef.current?.focus());
  }, []);
  const nextStage =
    flow.stage === 'protein'
      ? 'starch'
      : flow.stage === 'starch'
        ? 'vegetable'
        : flow.stage === 'vegetable'
          ? 'pantry'
          : 'adaptive';
  const changeStage = useCallback((stage: Stage, history: 'push' | 'replace' = 'push') => {
    const url = new URL(location.href);
    url.searchParams.set('step', stage);
    window.history[history === 'push' ? 'pushState' : 'replaceState'](
      { pantryPathStage: stage },
      '',
      url,
    );
    dispatch({ type: 'stage', stage });
  }, []);
  useEffect(() => {
    const onPopState = () => {
      const stage = new URLSearchParams(location.search).get('step') as Stage | null;
      dispatch({ type: 'stage', stage: stage && STAGE_ORDER.includes(stage) ? stage : 'cuisine' });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const goBack = () => changeStage(STAGE_ORDER[Math.max(0, stageIndex - 1)]),
    goResults = () => changeStage('results');

  return (
    <div className="app-shell" ref={appShellRef}>
      <a className="skip-link" href="#main">
        Skip to pantry finder
      </a>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="PantryPath home">
          <span className="brand-mark">
            <Sprout size={23} />
          </span>
          Pantry<span>Path</span>
          <span className="brand-dot">.</span>
        </Link>
        <div className="header-right">
          <span className="header-note">A little less waste. A little more dinner.</span>
          <ThemeToggle />
        </div>
      </header>
      <main id="main">
        <section className={`intro ${flow.stage !== 'cuisine' ? 'compact' : ''}`}>
          <div>
            <p className="eyebrow">
              <span className="status-dot" /> YOUR PANTRY. YOUR POSSIBILITIES.
            </p>
            <h1>
              Dinner is closer
              <br />
              than <em>you think.</em>
            </h1>
            <p className="intro-copy">
              Start with what you have. We’ll help you find what to make.
            </p>
          </div>
        </section>
        <div className="mobile-progress" aria-label={`Step ${stageIndex + 1} of 7: ${flow.stage}`}>
          <span>
            Step {stageIndex + 1} of 7 ·{' '}
            {flow.stage === 'starch'
              ? 'Starches'
              : flow.stage === 'adaptive'
                ? 'Questions'
                : fallbackLabel(flow.stage)}
          </span>
          <span className="mobile-progress-track">
            <span style={{ width: `${((stageIndex + 1) / STAGE_ORDER.length) * 100}%` }} />
          </span>
        </div>
        <nav className="discovery-progress" aria-label="Discovery progress">
          <ol>
            {STAGE_ORDER.map((item, index) => (
              <li
                key={item}
                className={
                  index === stageIndex ? 'current' : index <= flow.maxStage ? 'complete' : ''
                }
                aria-current={index === stageIndex ? 'step' : undefined}
              >
                {index <= flow.maxStage && index !== stageIndex ? (
                  <button onClick={() => changeStage(item)} aria-label={`Return to ${item}`}>
                    <Check size={12} />
                  </button>
                ) : (
                  <span>{index + 1}</span>
                )}
                <span className="step-label">
                  {item === 'starch'
                    ? 'Starches'
                    : item === 'adaptive'
                      ? 'Questions'
                      : fallbackLabel(item)}
                </span>
              </li>
            ))}
          </ol>
        </nav>
        {error && <ErrorNotice stale={Boolean(data)} onRetry={retry} />}
        {!data && loading ? (
          <section className="loading-state" aria-live="polite">
            <LoaderCircle className="spinner" />
            <h2>Setting the table…</h2>
            <p>Loading cuisines and pantry choices.</p>
          </section>
        ) : !data ? (
          <section className="loading-state">
            <CookingPot />
            <h2>We couldn’t set the table.</h2>
            <button className="secondary-button" onClick={retry}>
              Try again
            </button>
          </section>
        ) : flow.stage === 'results' ? (
          <ResultsView
            data={data}
            flow={flow}
            loading={loading}
            dispatch={dispatch}
            openRecipe={openRecipe}
            onEdit={() => changeStage('vegetable')}
            onRestart={() => {
              dispatch({ type: 'restart' });
              changeStage('cuisine', 'replace');
            }}
          />
        ) : (
          <div className="guided-workspace">
            <div className="mobile-mood-strip">
              <MoodPicker
                mood={flow.mood}
                onToggle={(dimension, value) => dispatch({ type: 'mood', dimension, value })}
              />
            </div>
            <section className="finder-column">
              <div className="flow-label">
                <span className="mini-number">{String(stageIndex + 1).padStart(2, '0')}</span>
                <span>
                  {flow.stage === 'cuisine'
                    ? 'SET THE TABLE'
                    : flow.stage === 'adaptive'
                      ? 'LET’S NARROW IT DOWN'
                      : 'A QUICK PANTRY CHECK'}
                </span>
                <span className="flow-line" />
              </div>
              <div className="finder-card">
                {flow.stage === 'cuisine' ? (
                  <CuisineStep
                    cuisines={data.cuisines}
                    selected={flow.cuisine}
                    onSelect={(cuisine) => dispatch({ type: 'cuisine', cuisine })}
                    onContinue={() => changeStage('protein')}
                  />
                ) : pantryStage ? (
                  <PantryStep
                    key={pantryStage.key}
                    stage={pantryStage}
                    ingredients={data.ingredients}
                    selected={flow.selected}
                    onToggle={(id) => dispatch({ type: 'toggleIngredient', id })}
                    onAdd={(ids) => dispatch({ type: 'addIngredients', ids })}
                    onBack={goBack}
                    onContinue={() => changeStage(nextStage)}
                    continueDisabled={pantryStage.key === 'pantry' && !dataCurrent}
                  />
                ) : !dataCurrent ? (
                  <QuestionLoading />
                ) : data.continueAsking && data.question ? (
                  <QuestionStep
                    data={data}
                    questionName={nameFor(data.question)}
                    historyCount={flow.history.length}
                    answering={answering}
                    queuedAnswers={queuedAnswers}
                    haveCount={flow.have.length}
                    onAnswer={answer}
                    onUndo={() => dispatch({ type: 'undo' })}
                    onOpenPantry={() => setPantryOpen(true)}
                  />
                ) : (
                  <div className="finished-content">
                    <span className="finished-icon">
                      <CookingPot size={40} />
                    </span>
                    <p className="eyebrow">YOUR SHORTLIST IS READY</p>
                    <h2>
                      {data.candidateCount <= 10
                        ? 'You’ve got a focused menu.'
                        : 'These are your strongest matches.'}
                    </h2>
                    <p>
                      {data.stopReason === 'question-cap'
                        ? `${data.candidateCount.toLocaleString()} recipes left; ten answers are enough to rank them.`
                        : data.stopReason === 'low-gain'
                          ? `${data.candidateCount.toLocaleString()} recipes left; more questions won’t improve the shortlist much.`
                          : 'We have enough information to show useful recommendations without another unnecessary question.'}
                    </p>
                    <div className="question-count">
                      <span>{flow.history.length}</span>
                      <div>
                        <strong>How many questions did it take?</strong>
                        <p>
                          {flow.history.length === 1
                            ? 'Just one useful question.'
                            : `${flow.history.length} questions to narrow the menu.`}
                        </p>
                      </div>
                    </div>
                    <button className="primary-button" onClick={goResults}>
                      View recipe results
                      <ArrowRight />
                    </button>
                  </div>
                )}
              </div>
              {flow.stage !== 'cuisine' && (
                <div className="finder-actions">
                  <button className="text-button" onClick={goBack} disabled={requestBusy}>
                    <ArrowLeft size={15} />
                    Back
                  </button>
                  {flow.stage === 'adaptive' && (
                    <button className="show-results" onClick={goResults} disabled={requestBusy}>
                      Show me what I’ve got
                      <ArrowRight size={16} />
                    </button>
                  )}
                </div>
              )}
            </section>
            <aside className="discovery-aside">
              <MoodPicker
                mood={flow.mood}
                onToggle={(dimension, value) => dispatch({ type: 'mood', dimension, value })}
              />
              <LiveMatches
                data={data}
                previousCountKey={settledKey ?? requestKey}
                loading={loading}
                onOpen={openRecipe}
                onViewAll={goResults}
                onRelax={() => dispatch({ type: 'relax' })}
              />
            </aside>
          </div>
        )}
      </main>
      {flow.stage !== 'results' && data && (
        <button className="mobile-match-bar" onClick={() => setMobileMatchesOpen(true)}>
          <Sparkles size={16} />
          <strong>{data.candidateCount.toLocaleString()} matches</strong>
          <span>See preview</span>
          <ChevronRight size={16} />
        </button>
      )}
      {mobileMatchesOpen && data && (
        <div className="mobile-sheet-backdrop" onMouseDown={() => setMobileMatchesOpen(false)}>
          <aside
            className="mobile-match-sheet"
            onMouseDown={(event) => event.stopPropagation()}
            aria-label="Live recipe matches"
          >
            <button
              className="dialog-close"
              aria-label="Close recipe preview"
              onClick={() => setMobileMatchesOpen(false)}
            >
              <X />
            </button>
            <LiveMatches
              data={data}
              previousCountKey={settledKey ?? requestKey}
              loading={loading}
              onOpen={openRecipe}
              onViewAll={() => {
                setMobileMatchesOpen(false);
                goResults();
              }}
              onRelax={() => dispatch({ type: 'relax' })}
            />
          </aside>
        </div>
      )}
      <button className="pantry-drawer-trigger" onClick={() => setPantryOpen(true)}>
        <CookingPot size={16} />
        My pantry <span>{flow.have.length}</span>
      </button>
      {pantryOpen && (
        <div className="drawer-backdrop" onMouseDown={() => setPantryOpen(false)}>
          <aside
            className="pantry-drawer"
            onMouseDown={(event) => event.stopPropagation()}
            aria-label="Your pantry"
          >
            <button
              className="dialog-close"
              aria-label="Close pantry"
              onClick={() => setPantryOpen(false)}
            >
              <p>×</p>
            </button>
            <p className="eyebrow">YOUR PANTRY</p>
            <h2>Ingredients you have</h2>
            {flow.have.length ? (
              <ul>
                {flow.have.map((id) => (
                  <li key={id}>
                    <span>{nameFor(id)}</span>
                    <button
                      aria-label={`Remove ${nameFor(id)}`}
                      onClick={() => dispatch({ type: 'removeIngredient', id })}
                    >
                      <X size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-copy">Your confirmed ingredients will appear here.</p>
            )}
          </aside>
        </div>
      )}
      {(detailLoading || detailError || detail) && (
        <RecipeDialog
          detail={detail}
          loading={detailLoading}
          error={detailError}
          have={flow.have}
          background={appShellRef}
          onClose={closeRecipe}
        />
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

function CuisineStep({
  cuisines,
  selected,
  onSelect,
  onContinue,
}: {
  cuisines: string[];
  selected: string | null;
  onSelect: (value: string | null) => void;
  onContinue: () => void;
}) {
  return (
    <div className="cuisine-content">
      <span className="section-icon">
        <CookingPot size={27} />
      </span>
      <p className="eyebrow">A LITTLE DIRECTION</p>
      <h2>What are you craving today?</h2>
      <p>Choose a cuisine from the recipe collection, or keep your options open.</p>
      <div className="cuisine-chips cuisine-grid" role="group" aria-label="Choose a cuisine">
        <button
          className={`ingredient-chip ${selected === null ? 'selected' : ''}`}
          aria-pressed={selected === null}
          onClick={() => onSelect(null)}
        >
          {selected === null && <Check size={14} />}Anything
        </button>
        {cuisines.map((item) => (
          <button
            key={item}
            className={`ingredient-chip ${selected === item ? 'selected' : ''}`}
            aria-pressed={selected === item}
            onClick={() => onSelect(item)}
          >
            {selected === item && <Check size={14} />}
            {item}
          </button>
        ))}
      </div>
      <button className="primary-button" onClick={onContinue}>
        Continue to proteins
        <ArrowRight size={18} />
      </button>
    </div>
  );
}

function PantryStep({
  stage,
  ingredients,
  selected,
  onToggle,
  onAdd,
  onBack,
  onContinue,
  continueDisabled = false,
}: {
  stage: (typeof PANTRY_STAGES)[number];
  ingredients: Ingredient[];
  selected: string[];
  onToggle: (id: string) => void;
  onAdd: (ids: string[]) => void;
  onBack: () => void;
  onContinue: () => void;
  continueDisabled?: boolean;
}) {
  const [expanded, setExpanded] = useState(false),
    [search, setSearch] = useState('');
  const pantryCategories = new Set(['other', 'seasoning', 'herb', 'spice', 'fat', 'dairy']);
  const available = ingredients.filter((item) =>
    stage.key === 'pantry'
      ? item.isStaple || pantryCategories.has(item.category) || Boolean(item.subgroup)
      : !item.isStaple && isPickerIngredient(item, stage.category),
  );
  const common = [...available]
    .sort(
      (a, b) =>
        (b.frequency ?? 0) - (a.frequency ?? 0) || (a.name ?? a.id).localeCompare(b.name ?? b.id),
    )
    .slice(0, 10);
  const visible = (expanded || search ? available : common).filter((item) =>
    `${item.name ?? item.id} ${(item.aliases ?? []).join(' ')}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const groups =
    !expanded && !search
      ? new Map<string, Ingredient[]>([['Most common', visible]])
      : visible.reduce((result, item) => {
          const group = item.subgroup ?? stage.name;
          result.set(group, [...(result.get(group) ?? []), item]);
          return result;
        }, new Map<string, Ingredient[]>());
  return (
    <>
      <div className="category-heading">
        <span className="section-icon">
          <Leaf size={27} />
        </span>
        <p className="eyebrow">
          PANTRY STEP {PANTRY_STAGES.findIndex((item) => item.key === stage.key) + 1} OF 4
        </p>
        <h2>{stage.title}</h2>
        <p>
          {stage.key === 'pantry'
            ? 'Select what is actually in your kitchen. Default staples are preselected and removable.'
            : 'Select every ingredient you have; these choices determine which recipes you can cook.'}
        </p>
      </div>
      {expanded && (
        <label className="ingredient-search">
          <Search size={16} />
          <span className="sr-only">Search {stage.name.toLowerCase()}</span>
          <input
            autoFocus
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Search ${stage.name.toLowerCase()}…`}
          />
        </label>
      )}
      <div className="ingredient-groups">
        {[...groups.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([group, items]) => (
            <section key={group}>
              <h3>{group}</h3>
              <div
                className="ingredient-chips"
                role="group"
                aria-label={`Select ${group.toLowerCase()}`}
              >
                {[...items]
                  .sort((a, b) => (a.name ?? a.id).localeCompare(b.name ?? b.id))
                  .map((item) => (
                    <button
                      key={item.id}
                      className={`ingredient-chip ${selected.includes(item.id) ? 'selected' : ''}`}
                      aria-pressed={selected.includes(item.id)}
                      onClick={() => onToggle(item.id)}
                    >
                      {selected.includes(item.id) ? <Check size={15} /> : <Plus size={15} />}
                      {item.name ?? fallbackLabel(item.id)}
                    </button>
                  ))}
              </div>
            </section>
          ))}
      </div>
      {stage.key === 'pantry' && (
        <button
          className="secondary-button"
          onClick={() =>
            onAdd(
              available
                .filter((item) =>
                  ['cumin', 'coriander', 'turmeric', 'chili', 'paprika', 'ginger', 'garlic'].some(
                    (term) => item.id.includes(term),
                  ),
                )
                .map((item) => item.id),
            )
          }
        >
          I have most spices
        </button>
      )}
      {!available.length && (
        <p className="selection-hint">No common options are available in this category.</p>
      )}
      {available.length > common.length && (
        <button
          className="show-more-button"
          onClick={() => {
            setExpanded((value) => !value);
            setSearch('');
          }}
        >
          {expanded ? 'Show common only' : `Show all ${available.length}`}
          <ChevronDown className={expanded ? 'rotated' : ''} size={16} />
        </button>
      )}
      <div className="category-actions">
        <button className="back-button" aria-label="Previous step" onClick={onBack}>
          <ArrowLeft />
        </button>
        <button className="primary-button" disabled={continueDisabled} onClick={onContinue}>
          {continueDisabled
            ? 'Updating recommendations…'
            : stage.key === 'pantry'
              ? 'Continue to smart questions'
              : 'Continue'}
          {continueDisabled ? (
            <LoaderCircle className="spinner" size={18} />
          ) : (
            <ArrowRight size={18} />
          )}
        </button>
      </div>
      <button
        className="text-button skip-category"
        disabled={continueDisabled}
        onClick={onContinue}
      >
        <SkipForward size={15} />
        None / skip
      </button>
    </>
  );
}

function QuestionLoading() {
  return (
    <div className="question-loading" role="status">
      <LoaderCircle className="spinner" />
      <p className="eyebrow">FINDING THE BEST NEXT QUESTION</p>
      <h2>Updating your recommendations…</h2>
      <p>Your latest pantry choices are being applied.</p>
    </div>
  );
}

function QuestionStep({
  data,
  questionName,
  historyCount,
  answering,
  queuedAnswers,
  haveCount,
  onAnswer,
  onUndo,
  onOpenPantry,
}: {
  data: DiscoveryResponse;
  questionName: string;
  historyCount: number;
  answering: boolean;
  queuedAnswers: number;
  haveCount: number;
  onAnswer: (answer: Answer) => void;
  onUndo: () => void;
  onOpenPantry: () => void;
}) {
  const estimated = Math.max(
      1,
      Math.ceil(Math.log2(Math.max(data.candidateCount, 11) / 10)) + historyCount,
    ),
    ingredient = data.ingredients.find((item) => item.id === data.question);
  const progress = Math.min(100, ((historyCount + 1) / estimated) * 100);
  return (
    <div className="question-content">
      <div className="question-topline">
        <p className="eyebrow">ONE USEFUL QUESTION</p>
        <span className="question-index">
          Question {historyCount + 1} of ~{estimated}
        </span>
      </div>
      <div className="question-progress" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>
      <div className="ingredient-visual" aria-hidden="true">
        <span>{ingredient?.icon ?? '🌿'}</span>
        <span className="orbit orbit-one" />
        <span className="orbit orbit-two" />
      </div>
      <p className="question-prompt">
        {questionName} would unlock {NUMBER_FORMAT.format(data.questionRequiredCount ?? 0)} more
        recipe{data.questionRequiredCount === 1 ? '' : 's'}.
      </p>
      <h2>
        Do you have <em>{ingredient?.questionLabel ?? questionName.toLowerCase()}</em>?
      </h2>
      <p className="question-subtitle">
        Answer Yes only if it is in your kitchen. Skip moves on without assuming you own it.
      </p>
      <div className="answer-buttons">
        <button
          className="answer-button answer-yes"
          onClick={() => onAnswer('yes')}
          aria-keyshortcuts="Y"
        >
          <Check />
          <span>Yes</span>
          <kbd aria-hidden="true">Y</kbd>
        </button>
        <button
          className="answer-button answer-no"
          onClick={() => onAnswer('no')}
          aria-keyshortcuts="N"
        >
          <X />
          <span>No</span>
          <kbd aria-hidden="true">N</kbd>
        </button>
        <button
          className="answer-button answer-skip"
          onClick={() => onAnswer('skip')}
          aria-keyshortcuts="S"
        >
          <SkipForward />
          <span>Skip</span>
          <kbd aria-hidden="true">S</kbd>
        </button>
      </div>
      {answering && (
        <p className="saving-answer" role="status">
          <LoaderCircle className="spinner" />
          Updating your matches…
          {queuedAnswers ? ` ${queuedAnswers} answer${queuedAnswers === 1 ? '' : 's'} queued.` : ''}
        </p>
      )}
      <div className="question-footer">
        <button
          className="text-button undo-button"
          disabled={!historyCount || answering}
          onClick={onUndo}
          aria-keyshortcuts="Z Backspace"
        >
          <Undo2 size={15} />
          Undo <kbd>Z / ⌫</kbd>
        </button>
        <div className="question-stats">
          <span>{historyCount ? `${historyCount} answered` : 'No questions answered yet'}</span>
          <button onClick={onOpenPantry}>
            {haveCount} in your pantry
            <ChevronRight size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}

function MoodPicker({
  mood,
  onToggle,
}: {
  mood: DiscoveryInput['mood'];
  onToggle: (dimension: keyof DiscoveryInput['mood'], value: number) => void;
}) {
  const active = MOODS.filter((item) => mood[item.dimension] === item.value).map(
    (item) => item.label,
  );
  return (
    <section className="mood-section" aria-label="Meal mood preferences">
      <div className="mood-header">
        <h2>What’s the mood?</h2>
        <span>{active.length ? `Mood: ${active.join(', ')}` : 'Optional, influences ranking'}</span>
      </div>
      <div className="mood-chips" role="group" aria-label="Meal mood">
        {MOODS.map((item) => {
          const selected = mood[item.dimension] === item.value;
          return (
            <button
              key={item.label}
              className={`mood-chip ${selected ? 'selected' : ''}`}
              aria-pressed={selected}
              onClick={() => onToggle(item.dimension, item.value)}
            >
              {selected && <Check size={13} />}
              {item.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function ShopToggle({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) {
  return (
    <section className="strict-mode">
      <div>
        <strong>Show recipes I’d need to shop for</strong>
        <p>Off by default. Turn on to see honest missing-ingredient matches.</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-label="Show recipes I’d need to shop for"
        aria-checked={enabled}
        className={enabled ? 'enabled' : ''}
        onClick={onToggle}
      >
        <span />
        {enabled ? 'On' : 'Off'}
      </button>
    </section>
  );
}

function LiveMatches({
  data,
  previousCountKey,
  loading,
  onOpen,
  onViewAll,
  onRelax,
}: {
  data: DiscoveryResponse;
  previousCountKey: string;
  loading: boolean;
  onOpen: (id: string) => void;
  onViewAll: () => void;
  onRelax: () => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <section className="live-matches" aria-live="polite">
      <button
        className="live-matches-heading"
        onClick={() => setCollapsed((value) => !value)}
        aria-expanded={!collapsed}
      >
        <span>
          <span className="status-dot" />
          LIVE MATCHES
        </span>
        <ChevronDown className={collapsed ? 'rotated' : ''} size={16} />
      </button>
      <div className="match-metrics">
        <LiveMetric
          label="Recipes you can make"
          value={data.candidateCount}
          updateKey={previousCountKey}
          loading={loading}
        />
        <LiveMetric
          label="Ready"
          value={data.makeNowCount ?? 0}
          updateKey={previousCountKey}
          loading={loading}
        />
        <LiveMetric
          label="With swaps"
          value={data.nearMatchCount ?? 0}
          updateKey={previousCountKey}
          loading={loading}
        />
      </div>
      <p className="ranking-explainer">
        Every required ingredient is owned, a selected staple, or covered by a vetted swap.
      </p>
      {!collapsed && (
        <>
          {data.results.slice(0, 3).map((recipe) => {
            const progress = ingredientProgress(recipe.requiredCount, recipe.missing.length);
            return (
              <article className="match-preview" key={recipe.id}>
                <Photo src={recipe.image} alt="" className="match-preview-image" />
                <div>
                  <h3>{recipe.title}</h3>
                  <p>
                    You have {recipe.coveredCount ?? progress.owned} of {progress.total} required
                  </p>
                  <button onClick={() => onOpen(recipe.id)}>View recipe</button>
                </div>
              </article>
            );
          })}
          {data.candidateCount === 0 ? (
            <div className="zero-matches">
              <p>Nothing yet. Add a few more ingredients or spices.</p>
              <button className="secondary-button" onClick={onRelax}>
                Reconsider my “No” answers
              </button>
            </div>
          ) : (
            <button className="view-all-matches" onClick={onViewAll}>
              View all matches
              <ArrowRight size={15} />
            </button>
          )}
        </>
      )}
    </section>
  );
}

function LiveMetric({
  label,
  value,
  updateKey,
  loading,
}: {
  label: string;
  value: number;
  updateKey: string;
  loading: boolean;
}) {
  const previous = useRef(value);
  const previousKey = useRef(updateKey);
  const [delta, setDelta] = useState<{ label: string; key: string } | null>(null);
  useEffect(() => {
    if (previousKey.current === updateKey) return;
    previousKey.current = updateKey;
    const change = matchDelta(previous.current, value);
    previous.current = value;
    // Delta copy is temporary feedback for the latest settled request.
    // oxlint-disable-next-line react/set-state-in-effect
    setDelta({ label: change.label || 'Rechecked', key: updateKey });
    const timeout = window.setTimeout(() => setDelta(null), 2_000);
    return () => window.clearTimeout(timeout);
  }, [updateKey, value]);
  return (
    <div className="match-metric">
      <span>{label}</span>
      <div>
        <AnimatedCount key={`${label}-${updateKey}`} value={value} />
        <small key={delta?.key ?? updateKey} className={delta ? 'delta-chip' : ''}>
          {delta?.label ?? (loading ? 'Updating…' : '')}
        </small>
      </div>
    </div>
  );
}

function AnimatedCount({ value }: { value: number }) {
  const [displayed, setDisplayed] = useState(value);
  const previous = useRef(value);
  useEffect(() => {
    const start = previous.current;
    previous.current = value;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || start === value) {
      // oxlint-disable-next-line react/set-state-in-effect
      setDisplayed(value);
      return;
    }
    const started = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / 320);
      setDisplayed(Math.round(start + (value - start) * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <strong className="match-count">{NUMBER_FORMAT.format(displayed)}</strong>;
}

function ResultsView({
  data,
  flow,
  loading,
  dispatch,
  openRecipe,
  onEdit,
  onRestart,
}: {
  data: DiscoveryResponse;
  flow: FlowState;
  loading: boolean;
  dispatch: React.Dispatch<Action>;
  openRecipe: (id: string) => void;
  onEdit: () => void;
  onRestart: () => void;
}) {
  return (
    <section className="results-experience" aria-labelledby="results-title">
      <div className="results-toolbar">
        <div>
          <p className="eyebrow">YOUR DINNER, DISCOVERED</p>
          <h2 id="results-title">Recipes for your pantry</h2>
          <p>
            {data.candidateCount.toLocaleString()} possible match
            {data.candidateCount === 1 ? '' : 'es'} · {flow.history.length} question
            {flow.history.length === 1 ? '' : 's'} answered
          </p>
        </div>
        <button className="secondary-button" onClick={onEdit}>
          <ArrowLeft size={16} />
          Edit ingredients
        </button>
      </div>
      <div className="results-preferences">
        <MoodPicker
          mood={flow.mood}
          onToggle={(dimension, value) => dispatch({ type: 'mood', dimension, value })}
        />
        <ShopToggle enabled={flow.showShop} onToggle={() => dispatch({ type: 'toggleShop' })} />
      </div>
      {loading && (
        <p className="refresh-status" role="status">
          <LoaderCircle className="spinner" />
          Refreshing this page…
        </p>
      )}
      {data.results.length ? (
        <>
          <div className="recipe-grid">
            {data.results.map((recipe) => (
              <RecipeCard key={recipe.id} recipe={recipe} onOpen={openRecipe} />
            ))}
          </div>
          {flow.page === 0 && flow.pageSize < 20 && data.candidateCount > data.results.length && (
            <button
              className="secondary-button load-more"
              disabled={loading}
              onClick={() => dispatch({ type: 'loadMore' })}
            >
              Load 10 more recipes
              <ChevronDown size={16} />
            </button>
          )}
        </>
      ) : (
        <div className="empty-state">
          <CookingPot size={32} />
          <h3>No recipes match these answers.</h3>
          <p>Reconsider unavailable ingredients or edit your pantry.</p>
          {flow.haveNot.length > 0 && (
            <button className="secondary-button" onClick={() => dispatch({ type: 'relax' })}>
              Reconsider my “No” answers
            </button>
          )}
        </div>
      )}
      <div className="pagination">
        <button
          className="secondary-button"
          disabled={flow.page === 0 || loading}
          onClick={() => dispatch({ type: 'page', page: flow.page - 1 })}
        >
          <ChevronLeft />
          Previous
        </button>
        <span>Page {flow.page + 1}</span>
        <button
          className="secondary-button"
          disabled={loading || (flow.page + 1) * flow.pageSize >= data.candidateCount}
          onClick={() => dispatch({ type: 'page', page: flow.page + 1 })}
        >
          Next
          <ChevronRight />
        </button>
      </div>
      <div className="finish-actions">
        <button
          className="text-button"
          disabled={!flow.history.length || loading}
          onClick={() => dispatch({ type: 'undo' })}
        >
          <Undo2 size={15} />
          Undo last answer
        </button>
        <button className="text-button restart-button" onClick={onRestart}>
          <RotateCcw size={15} />
          Start over
        </button>
      </div>
    </section>
  );
}

function RecipeCard({ recipe, onOpen }: { recipe: DiscoveryCard; onOpen: (id: string) => void }) {
  const ready = recipe.tier === 'ready' || (!recipe.tier && recipe.missing.length === 0);
  const swapCount = recipe.swaps?.length ?? 0;
  return (
    <article className="recipe-grid-card">
      <Photo className="recipe-grid-image" src={recipe.image} alt={recipe.title} />
      <div className="recipe-grid-content">
        <div className="recipe-card-badges">
          <span>{recipe.cuisine ?? 'Recipe'}</span>
          <span className={ready ? 'ready-text' : ''}>
            {ready
              ? 'Ready to cook'
              : recipe.tier === 'swaps'
                ? `Cookable with ${swapCount} swap${swapCount === 1 ? '' : 's'}`
                : `Missing ${recipe.missing.length}`}
          </span>
        </div>
        <h3>{recipe.title}</h3>
        <p>
          <Clock size={14} />
          {recipe.minutes} min
        </p>
        <p>
          You have {recipe.coveredCount ?? (recipe.requiredCount ?? 0) - recipe.missing.length} of{' '}
          {recipe.requiredCount ?? 0} required
        </p>
        {recipe.swaps?.map((swap) => (
          <p className="missing-copy" key={`${swap.from}-${swap.to.join('-')}`}>
            Use {swap.to.map(fallbackLabel).join(' + ')} instead of {fallbackLabel(swap.from)}
            {swap.ratio ? ` · ${swap.ratio}` : ''}
          </p>
        ))}
        {!ready && (
          <p className="missing-copy">
            Missing: {recipe.missing.slice(0, 3).map(fallbackLabel).join(', ')}
          </p>
        )}
        <button className="secondary-button" onClick={() => onOpen(recipe.id)}>
          View recipe
        </button>
        {recipe.sourceUrl && (
          <a href={recipe.sourceUrl} target="_blank" rel="noreferrer" className="text-button">
            Original recipe
          </a>
        )}
      </div>
    </article>
  );
}

function RecipeDialog({
  detail,
  loading,
  error,
  have,
  background,
  onClose,
}: {
  detail: RecipeDetail | null;
  loading: boolean;
  error: string | null;
  have: string[];
  background: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLElement>(null),
    closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const shell = background.current;
    const siblings = shell
      ? ([...shell.children].filter(
          (element) => !element.classList.contains('recipe-dialog-backdrop'),
        ) as HTMLElement[])
      : [];
    siblings.forEach((element) => element.setAttribute('inert', ''));
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = [
        ...(dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? []),
      ];
      if (!focusable.length) return;
      const first = focusable[0],
        last = focusable.at(-1)!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = previousOverflow;
      siblings.forEach((element) => element.removeAttribute('inert'));
    };
  }, [background, onClose]);
  return (
    <div className="recipe-dialog-backdrop" onMouseDown={onClose}>
      <section
        ref={dialogRef}
        className="recipe-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={detail?.title ?? 'Recipe details'}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button
          ref={closeRef}
          className="dialog-close"
          aria-label="Close recipe details"
          onClick={onClose}
        >
          <X />
        </button>
        {loading ? (
          <div className="loading-state">
            <LoaderCircle className="spinner" />
            <h2>Loading recipe…</h2>
          </div>
        ) : error ? (
          <div className="loading-state">
            <CookingPot />
            <h2>Recipe details unavailable</h2>
            <p>{error}</p>
          </div>
        ) : (
          detail && (
            <>
              <Photo className="dialog-image" src={detail.image} alt={detail.title} />
              <div className="dialog-content">
                <p className="eyebrow">
                  {detail.cuisine ?? 'PantryPath'} · {detail.category ?? 'Recipe'}
                </p>
                <h2>{detail.title}</h2>
                <p className="dialog-summary">
                  <Clock size={14} /> {detail.minutes} minutes
                </p>
                {detail.description && <p>{detail.description}</p>}
                {detail.sourceUrl && (
                  <a
                    href={detail.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="secondary-button"
                  >
                    View original recipe
                  </a>
                )}
                <h3>What you’ll need</h3>
                <p className="dialog-summary">
                  {detail.tier === 'ready'
                    ? 'You can make this right now.'
                    : detail.tier === 'swaps'
                      ? `Make it with ${detail.swaps?.length ?? 0} vetted swap${detail.swaps?.length === 1 ? '' : 's'}.`
                      : `You still need ${detail.missing.length} required ingredient${detail.missing.length === 1 ? '' : 's'}.`}
                </p>
                <h4>You have</h4>
                <ul className="detail-ingredients">
                  {detail.ingredients
                    ?.filter((ingredient) => ingredient.isRequired && have.includes(ingredient.id))
                    .map((ingredient) => (
                      <li key={ingredient.id} className="owned">
                        <Check size={14} />
                        {ingredient.name}
                      </li>
                    ))}
                </ul>
                {!!detail.swaps?.length && <h4>Swap</h4>}
                <ul className="detail-ingredients">
                  {detail.swaps?.map((swap) => (
                    <li key={swap.from}>
                      <ArrowRight size={14} /> Use {swap.to.map(fallbackLabel).join(' + ')} instead
                      of {fallbackLabel(swap.from)}
                      {swap.ratio ? ` · ${swap.ratio}` : ''} ({swap.quality})
                    </li>
                  ))}
                </ul>
                {!!detail.missing.length && <h4>Missing</h4>}
                <ul className="detail-ingredients">
                  {detail.missing.map((id) => (
                    <li key={id}>
                      <X size={14} />
                      {fallbackLabel(id)}
                    </li>
                  ))}
                </ul>
                <h4>Optional</h4>
                <ul className="detail-ingredients">
                  {detail.ingredients
                    ?.filter((ingredient) => !ingredient.isRequired)
                    .map((ingredient) => (
                      <li key={ingredient.id}>{ingredient.name}</li>
                    ))}
                </ul>
                {detail.instructions?.length ? (
                  <>
                    <h3>Method</h3>
                    <ol className="method-list">
                      {detail.instructions.map((instruction, index) => (
                        <li key={index}>{instruction}</li>
                      ))}
                    </ol>
                  </>
                ) : (
                  <p className="empty-copy">
                    Cooking instructions are not available for this recipe.
                  </p>
                )}
              </div>
            </>
          )
        )}
      </section>
    </div>
  );
}
