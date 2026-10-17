import Link from 'next/link';
import ThemeToggle from '../components/ThemeToggle';

export default function Home() {
  return (
    <main className="landing">
      <header className="landing-nav">
        <Link className="brand" href="/">
          <span className="brand-mark">P</span>Pantry<span>Path</span>
          <span className="brand-dot">.</span>
        </Link>
        <div className="landing-actions">
          <ThemeToggle />
          <Link className="nav-link" href="/discover">
            Start discovering
          </Link>
        </div>
      </header>
      <section className="hero">
        <p className="eyebrow">COOK WHAT YOU ALREADY HAVE</p>
        <h1>
          Good food starts with <em>what you have.</em>
        </h1>
        <p>Discover delicious recipes using ingredients already in your kitchen.</p>
        <Link className="hero-cta" href="/discover">
          Find my next meal <span>→</span>
        </Link>
        <div className="hero-note">
          <span>01</span>
          <p>Pick a craving</p>
          <span>02</span>
          <p>Tell us your staples</p>
          <span>03</span>
          <p>Find dinner</p>
        </div>
      </section>
      <section className="how">
        <p className="eyebrow">HOW PANTRYPATH WORKS</p>
        <div>
          <article>
            <b>Start simply</b>
            <p>Choose a cuisine and the main ingredients you remember.</p>
          </article>
          <article>
            <b>Answer smarter</b>
            <p>We ask only the questions that narrow your options.</p>
          </article>
          <article>
            <b>Cook with confidence</b>
            <p>See what you can make now and what you might be missing.</p>
          </article>
        </div>
      </section>
    </main>
  );
}
