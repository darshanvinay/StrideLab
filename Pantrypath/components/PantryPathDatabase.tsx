'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Clock, CookingPot,
  Leaf, LoaderCircle, Plus, RotateCcw, SkipForward, Sparkles, Sprout, Undo2, X,
} from 'lucide-react';
import type { DiscoveryCard, DiscoveryInput } from '../lib/discovery';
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
  { key: 'protein', name: 'Proteins', title: 'Which proteins do you have?', categories: ['protein', 'legume'] },
  { key: 'grain', name: 'Grains & starches', title: 'Which grains or starches do you have?', categories: ['grain'] },
  { key: 'vegetable', name: 'Vegetables', title: 'Which vegetables do you have?', categories: ['vegetable'] },
] as const;

type Stage = 'cuisine' | 'protein' | 'grain' | 'vegetable' | 'adaptive' | 'results';
type Answer = 'yes' | 'no' | 'skip';
type AnswerHistory = { id: string; hadHave: boolean; hadHaveNot: boolean };
type DetailIngredient = { id: string; name: string; isRequired: boolean; quantity?: string };
type RecipeDetail = DiscoveryCard & { description?: string; instructions?: string[]; ingredients: DetailIngredient[] };

const STAGE_ORDER: Stage[] = ['cuisine', 'protein', 'grain', 'vegetable', 'adaptive', 'results'];
const label = (id: string) => id.replaceAll('-', ' ').replace(/^./, character => character.toUpperCase());
const addUnique = (items: string[], value: string) => items.includes(value) ? items : [...items, value];
const without = (items: string[], value: string) => items.filter(item => item !== value);

function Photo({ src, alt, className }: { src?: string; alt: string; className: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return src && !failed
    ? <img className={className} src={src} alt={alt} onError={() => setFailed(true)} />
    : <div className={`${className} recipe-image-fallback`} role="img" aria-label={`${alt} image unavailable`}><CookingPot size={24} /></div>;
}

function ErrorNotice({ stale, onRetry }: { stale: boolean; onRetry: () => void }) {
  return <div className="error-notice" role="alert">
    <div><strong>We couldn’t refresh your recipes.</strong><p>{stale ? 'Your last results are still shown and may be out of date.' : 'Check your connection and try again.'}</p></div>
    <button className="secondary-button" type="button" onClick={onRetry}>Try again</button>
  </div>;
}

export default function PantryPathDatabase() {
  const [have, setHave] = useState<string[]>([]);
  const [haveNot, setHaveNot] = useState<string[]>([]);
  const [asked, setAsked] = useState<string[]>([]);
  const [history, setHistory] = useState<AnswerHistory[]>([]);
  const [cuisine, setCuisine] = useState<string | null>(null);
  const [mood, setMood] = useState<DiscoveryInput['mood']>({});
  const [stage, setStage] = useState<Stage>('cuisine');
  const [page, setPage] = useState(0);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);
  const [detail, setDetail] = useState<RecipeDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const input = useMemo<DiscoveryInput>(() => ({
    have, haveNot, asked, cuisine, mood, page, pageSize: 20,
  }), [have, haveNot, asked, cuisine, mood, page]);
  const { data, loading, error, retry, requestKey, settledKey } = useDiscovery(input);
  const stageIndex = STAGE_ORDER.indexOf(stage);
  const pantryStage = PANTRY_STAGES.find(item => item.key === stage);
  const requestBusy = pendingQuestion !== null || loading;
  const answering = requestBusy || Boolean(error);

  useEffect(() => {
    if (pendingQuestion && settledKey === requestKey) {
      pendingRef.current = null;
      setPendingQuestion(null);
    }
  }, [pendingQuestion, requestKey, settledKey]);

  useEffect(() => {
    if (stage !== 'adaptive') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const value = ({ y: 'yes', n: 'no', s: 'skip' } as const)[event.key.toLowerCase() as 'y' | 'n' | 's'];
      if (value) { event.preventDefault(); answer(value); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function moveTo(next: Stage) {
    setPage(0);
    setStage(next);
  }

  function goBack() {
    const previous = STAGE_ORDER[Math.max(0, stageIndex - 1)];
    moveTo(previous);
  }

  function toggleIngredient(id: string) {
    setHave(items => items.includes(id) ? without(items, id) : [...items, id]);
    setHaveNot(items => without(items, id));
  }

  function toggleMood(dimension: keyof DiscoveryInput['mood'], value: number) {
    setPage(0);
    setMood(current => ({ ...current, [dimension]: current[dimension] === value ? undefined : value }));
  }

  const answer = useCallback((value: Answer) => {
    const id = data?.question;
    if (!id || pendingRef.current || loading || error || asked.includes(id)) return;
    pendingRef.current = id;
    setPendingQuestion(id);
    setHistory(items => [...items, { id, hadHave: have.includes(id), hadHaveNot: haveNot.includes(id) }]);
    setAsked(items => addUnique(items, id));
    if (value === 'yes') {
      setHave(items => addUnique(items, id));
      setHaveNot(items => without(items, id));
    } else if (value === 'no') {
      setHaveNot(items => addUnique(items, id));
      setHave(items => without(items, id));
    }
    setPage(0);
  }, [asked, data?.question, error, have, haveNot, loading]);

  function undo() {
    const previous = history.at(-1);
    if (!previous || pendingRef.current) return;
    setHistory(items => items.slice(0, -1));
    setAsked(items => without(items, previous.id));
    setHave(items => previous.hadHave ? addUnique(items, previous.id) : without(items, previous.id));
    setHaveNot(items => previous.hadHaveNot ? addUnique(items, previous.id) : without(items, previous.id));
    moveTo('adaptive');
  }

  function restart() {
    setHave([]); setHaveNot([]); setAsked([]); setHistory([]); setCuisine(null); setMood({}); setPage(0);
    moveTo('cuisine');
  }

  async function openRecipe(id: string) {
    setDetailError(null);
    setDetailLoading(true);
    try {
      const response = await fetch(`/api/recipes/${encodeURIComponent(id)}`);
      const body = await response.json().catch(() => null) as RecipeDetail | { error?: string } | null;
      if (!response.ok) throw new Error(body && 'error' in body ? body.error : 'Recipe details could not be loaded.');
      setDetail(body as RecipeDetail);
    } catch (reason) {
      setDetailError(reason instanceof Error ? reason.message : 'Recipe details could not be loaded.');
    } finally {
      setDetailLoading(false);
    }
  }

  const options = pantryStage
    ? data?.ingredients.filter(ingredient => !ingredient.isStaple && pantryStage.categories.some(category => category === ingredient.category)).slice(0, 24) ?? []
    : [];

  return <div className="app-shell">
    <a className="skip-link" href="#main">Skip to pantry finder</a>
    <header className="site-header">
      <a className="brand" href="/" aria-label="PantryPath home"><span className="brand-mark"><Sprout size={23} /></span>Pantry<span>Path</span><span className="brand-dot">.</span></a>
      <div className="header-right"><span className="header-note">A little less waste. A little more dinner.</span><ThemeToggle /></div>
    </header>

    <main id="main">
      <section className="intro"><div><p className="eyebrow"><span className="status-dot" /> YOUR PANTRY. YOUR POSSIBILITIES.</p><h1>Dinner is closer<br />than <em>you think.</em></h1><p className="intro-copy">Start with what you have. We’ll help you find what to make.</p></div></section>
      <nav className="discovery-progress" aria-label="Discovery progress"><ol>{STAGE_ORDER.map((item, index) => <li key={item} className={index === stageIndex ? 'current' : index < stageIndex ? 'complete' : ''} aria-current={index === stageIndex ? 'step' : undefined}><span>{index < stageIndex ? <Check size={12} /> : index + 1}</span>{item === 'grain' ? 'Starches' : item === 'adaptive' ? 'Questions' : label(item)}</li>)}</ol></nav>

      {error && <ErrorNotice stale={Boolean(data)} onRetry={retry} />}
      {!data && loading ? <section className="loading-state" aria-live="polite"><LoaderCircle className="spinner" /><h2>Setting the table…</h2><p>Loading cuisines and pantry choices.</p></section>
      : !data ? <section className="loading-state"><CookingPot /><h2>We couldn’t set the table.</h2><button className="secondary-button" onClick={retry}>Try again</button></section>
      : stage === 'results' ? <section className="results-experience" aria-labelledby="results-title">
        <div className="results-toolbar"><div><p className="eyebrow">YOUR DINNER, DISCOVERED</p><h2 id="results-title">Recipes for your pantry</h2><p>{data.candidateCount} possible match{data.candidateCount === 1 ? '' : 'es'} · {history.length} question{history.length === 1 ? '' : 's'} answered</p></div><button className="secondary-button" onClick={() => moveTo('vegetable')}><ArrowLeft size={16} />Edit ingredients</button></div>
        <MoodPicker mood={mood} onToggle={toggleMood} />
        {loading && <p className="refresh-status" role="status"><LoaderCircle className="spinner" />Refreshing this page…</p>}
        {data.results.length ? <div className="recipe-grid">{data.results.map(recipe => <RecipeCard key={recipe.id} recipe={recipe} onOpen={openRecipe} />)}</div>
          : <div className="empty-state"><CookingPot size={32} /><h3>No recipes match these answers.</h3><p>Go back and revise an ingredient, or undo your last adaptive answer.</p>{history.length > 0 && <button className="secondary-button" onClick={undo}><Undo2 size={15} />Undo last answer</button>}</div>}
        <div className="pagination"><button className="secondary-button" disabled={page === 0 || loading} onClick={() => setPage(value => Math.max(0, value - 1))}><ChevronLeft />Previous</button><span>Page {page + 1}</span><button className="secondary-button" disabled={loading || (page + 1) * 20 >= data.candidateCount} onClick={() => setPage(value => value + 1)}>Next<ChevronRight /></button></div>
        <div className="finish-actions"><button className="text-button" disabled={!history.length || loading} onClick={undo}><Undo2 size={15} />Undo last answer</button><button className="text-button" onClick={restart}><RotateCcw size={15} />Start over</button></div>
      </section> : <div className="guided-workspace"><section className="finder-column"><div className="flow-label"><span className="mini-number">01</span><span>{stage === 'cuisine' ? 'SET THE TABLE' : stage === 'adaptive' ? 'LET’S NARROW IT DOWN' : 'A QUICK PANTRY CHECK'}</span><span className="flow-line" /></div><div className="finder-card">
        {stage === 'cuisine' ? <div className="cuisine-content"><span className="section-icon"><CookingPot size={27} /></span><p className="eyebrow">A LITTLE DIRECTION</p><h2>What are you craving today?</h2><p>Choose a cuisine from the recipe collection, or keep your options open.</p><div className="cuisine-chips" role="group" aria-label="Choose a cuisine"><button className={`ingredient-chip ${cuisine === null ? 'selected' : ''}`} aria-pressed={cuisine === null} onClick={() => setCuisine(null)}>Anything</button>{data.cuisines.map(item => <button key={item} className={`ingredient-chip ${cuisine === item ? 'selected' : ''}`} aria-pressed={cuisine === item} onClick={() => setCuisine(item)}>{item}</button>)}</div><button className="primary-button" onClick={() => moveTo('protein')}>Continue to proteins<ArrowRight size={18} /></button></div>
        : pantryStage ? <><div className="category-heading"><span className="section-icon"><Leaf size={27} /></span><p className="eyebrow">PANTRY STEP {stageIndex} OF 3</p><h2>{pantryStage.title}</h2><p>Select all that apply. Unselected ingredients stay unknown.</p></div><div className="ingredient-chips" role="group" aria-label={`Select ${pantryStage.name.toLowerCase()}`}>{options.map(ingredient => <button key={ingredient.id} className={`ingredient-chip ${have.includes(ingredient.id) ? 'selected' : ''}`} aria-pressed={have.includes(ingredient.id)} onClick={() => toggleIngredient(ingredient.id)}>{have.includes(ingredient.id) ? <Check size={15} /> : <Plus size={15} />}{label(ingredient.id)}</button>)}</div>{options.length === 0 && <p className="selection-hint">No common options are available in this category.</p>}<div className="category-actions"><button className="back-button" aria-label="Previous step" onClick={goBack}><ArrowLeft /></button><button className="primary-button" onClick={() => moveTo(stage === 'protein' ? 'grain' : stage === 'grain' ? 'vegetable' : 'adaptive')}>{stage === 'vegetable' ? 'Continue to smart questions' : 'Continue'}<ArrowRight size={18} /></button></div><button className="text-button skip-category" onClick={() => moveTo(stage === 'protein' ? 'grain' : stage === 'grain' ? 'vegetable' : 'adaptive')}><SkipForward size={15} />None / skip</button></>
        : data.continueAsking && data.question ? <div className="question-content"><div className="question-topline"><p className="eyebrow">ONE USEFUL QUESTION</p><span className="question-index">{String(history.length + 1).padStart(2, '0')}</span></div><div className="ingredient-visual" aria-hidden="true"><Sprout size={48} /><span className="orbit orbit-one" /><span className="orbit orbit-two" /></div><p className="question-prompt">Have a look in your pantry…</p><h2>Do you have <em>{label(data.question).toLowerCase()}?</em></h2><p className="question-subtitle">Your answer is saved before we ask the next question.</p><div className="answer-buttons"><button className="answer-button answer-yes" disabled={answering} onClick={() => answer('yes')} aria-keyshortcuts="Y"><Check /><span>Yes</span><kbd aria-hidden="true">Y</kbd></button><button className="answer-button answer-no" disabled={answering} onClick={() => answer('no')} aria-keyshortcuts="N"><X /><span>No</span><kbd aria-hidden="true">N</kbd></button><button className="answer-button answer-skip" disabled={answering} onClick={() => answer('skip')} aria-keyshortcuts="S"><SkipForward /><span>Skip</span><kbd aria-hidden="true">S</kbd></button></div>{answering && <p className="saving-answer" role="status"><LoaderCircle className="spinner" />Saving your answer…</p>}<div className="question-footer"><button className="text-button" disabled={!history.length || answering} onClick={undo}><Undo2 size={15} />Undo</button><span>{history.length} answered · {have.length} in your pantry</span></div></div>
        : <div className="finished-content"><span className="finished-icon"><CookingPot size={40} /></span><p className="eyebrow">YOUR SHORTLIST IS READY</p><h2>{data.candidateCount <= 5 ? 'You’ve got a focused menu.' : 'These are your strongest matches.'}</h2><p>We have enough information to show useful recommendations without asking another unnecessary question.</p><div className="question-count"><span>{history.length}</span><div><strong>How many questions did it take?</strong><p>{history.length === 1 ? 'Just one useful question.' : `${history.length} questions to narrow the menu.`}</p></div></div><button className="primary-button" onClick={() => moveTo('results')}>View recipe results<ArrowRight /></button></div>}
      </div>{stage !== 'cuisine' && <div className="finder-actions"><button className="text-button" onClick={goBack} disabled={requestBusy}><ArrowLeft size={15} />Back</button>{stage === 'adaptive' && <button className="show-results" onClick={() => moveTo('results')} disabled={requestBusy}>Show me what I’ve got<ArrowRight size={16} /></button>}</div>}</section><aside className="discovery-aside"><MoodPicker mood={mood} onToggle={toggleMood} /><div className="pantry-summary"><Sparkles /><h2>{data.candidateCount} possibilities</h2><p>Your list updates after each answer. Results stay out of the way until you’re ready to view them.</p></div></aside></div>}
    </main>

    {(detailLoading || detailError || detail) && <div className="recipe-dialog-backdrop" onMouseDown={() => { setDetail(null); setDetailError(null); }}><section className="recipe-dialog" role="dialog" aria-modal="true" aria-label={detail?.title ?? 'Recipe details'} onMouseDown={event => event.stopPropagation()}><button className="dialog-close" aria-label="Close recipe details" onClick={() => { setDetail(null); setDetailError(null); }}><X /></button>{detailLoading ? <div className="loading-state"><LoaderCircle className="spinner" /><h2>Loading recipe…</h2></div> : detailError ? <div className="loading-state"><CookingPot /><h2>Recipe details unavailable</h2><p>{detailError}</p></div> : detail && <><Photo className="dialog-image" src={detail.image} alt={detail.title} /><div className="dialog-content"><p className="eyebrow">{detail.cuisine ?? 'PantryPath'} · {detail.category ?? 'Recipe'}</p><h2>{detail.title}</h2><p className="dialog-summary"><Clock size={14} /> {detail.minutes} minutes</p>{detail.description && <p>{detail.description}</p>}<h3>What you’ll need</h3><ul className="detail-ingredients">{detail.ingredients?.map(ingredient => { const owned = have.includes(ingredient.id); return <li key={`${ingredient.id}-${ingredient.isRequired}`} className={owned ? 'owned' : ''}>{owned ? <Check size={14} /> : <Plus size={14} />}<span>{ingredient.quantity ? `${ingredient.quantity} ` : ''}{ingredient.name}{ingredient.isRequired ? '' : ' (optional)'}</span></li>; })}</ul>{detail.instructions?.length ? <><h3>Method</h3><ol className="method-list">{detail.instructions.map((instruction, index) => <li key={index}>{instruction}</li>)}</ol></> : <p className="empty-copy">Cooking instructions are not available for this recipe.</p>}</div></>}</section></div>}
    <footer className="site-footer"><span>Good food. Less guesswork.</span><span>Made for the ingredients you already have.<Sprout size={15} /></span></footer>
  </div>;
}

function MoodPicker({ mood, onToggle }: { mood: DiscoveryInput['mood']; onToggle: (dimension: keyof DiscoveryInput['mood'], value: number) => void }) {
  return <section className="mood-section" aria-labelledby="mood-title"><div className="mood-header"><h2 id="mood-title">What’s the mood?</h2><span>Optional, always changeable</span></div><div className="mood-chips" role="group" aria-label="Meal mood">{MOODS.map(item => <button key={item.label} className={`mood-chip ${mood[item.dimension] === item.value ? 'selected' : ''}`} aria-pressed={mood[item.dimension] === item.value} onClick={() => onToggle(item.dimension, item.value)}>{item.label}</button>)}</div></section>;
}

function RecipeCard({ recipe, onOpen }: { recipe: DiscoveryCard; onOpen: (id: string) => void }) {
  const ready = recipe.missing.length === 0;
  return <article className="recipe-grid-card"><Photo className="recipe-grid-image" src={recipe.image} alt={recipe.title} /><div className="recipe-grid-content"><div className="recipe-card-badges"><span>{recipe.cuisine ?? 'Recipe'}</span><span className={ready ? 'ready-text' : ''}>{ready ? 'Ready to make' : `${recipe.missing.length} missing`}</span></div><h3>{recipe.title}</h3><p><Clock size={14} />{recipe.minutes} min</p>{!ready && <p className="missing-copy">Missing: {recipe.missing.slice(0, 3).map(label).join(', ')}{recipe.missing.length > 3 ? ` +${recipe.missing.length - 3}` : ''}</p>}<button className="secondary-button" onClick={() => onOpen(recipe.id)}>View recipe<ArrowRight size={15} /></button></div></article>;
}
