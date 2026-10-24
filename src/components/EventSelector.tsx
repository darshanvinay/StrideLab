import { SPORT_EVENTS } from '../events'
import type { SportEventId } from '../types'
import { CheckIcon, RunnerIcon } from './icons'

export function EventSelector({ value, onChange }: { value: SportEventId; onChange: (id: SportEventId) => void }) {
  return (
    <div role="radiogroup" aria-label="Athletic event" className="grid gap-3 sm:grid-cols-2">
      {SPORT_EVENTS.map((event) => {
        const selected = event.id === value
        return (
          <button
            key={event.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(event.id)}
            className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-accent ${
              selected ? 'border-lime-accent/60 bg-lime-accent/5' : 'border-ink-700 bg-ink-800 hover:border-ink-600'
            }`}
          >
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${selected ? 'bg-lime-accent text-ink-950' : 'bg-ink-700 text-ink-300'}`}>
              <RunnerIcon />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="font-medium text-ink-100">{event.name}</span>
                {selected && <CheckIcon className="text-lime-accent" />}
              </span>
              <span className="mt-0.5 block text-sm text-ink-400">{event.description}</span>
            </span>
          </button>
        )
      })}
      <div className="flex items-center rounded-xl border border-dashed border-ink-700 p-4 text-sm text-ink-400">
        More events will be added in future releases.
      </div>
    </div>
  )
}
