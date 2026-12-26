import type { RemovedSentence } from '../../ai/factCheck'

/** Sentences the fact check took out of AI text. */
export function RemovedSentences({ removed }: { removed: RemovedSentence[] }) {
  if (!removed.length) return null
  return (
    <details className="mt-3 text-xs text-ink-400">
      <summary className="cursor-pointer hover:text-ink-100">
        {removed.length === 1 ? '1 AI sentence was' : `${removed.length} AI sentences were`} removed because StrideLab could not support {removed.length === 1 ? 'it' : 'them'}
      </summary>
      <ul className="mt-2 list-disc space-y-1 pl-4">
        {removed.map((r, i) => (
          <li key={i}>
            <s>{r.text}</s> (It {r.reason}.)
          </li>
        ))}
      </ul>
    </details>
  )
}
