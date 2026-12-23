export function TimeChip({ t, onSeek }: { t: number; onSeek: (t: number) => void }) {
  return (
    <button
      type="button"
      onClick={() => onSeek(t)}
      className="rounded border border-ink-600 px-1.5 py-0.5 font-mono text-[11px] text-ink-100 hover:border-lime-accent hover:text-lime-accent"
      title="Jump to this moment in the video"
    >
      ▶ {t.toFixed(2)} s
    </button>
  )
}
