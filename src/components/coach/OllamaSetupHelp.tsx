import { useState } from 'react'
import { AI_CONFIG } from '../../ai/config'
import type { ProviderStatus } from '../../ai/types'
import { AlertIcon, CheckIcon, RefreshIcon } from '../icons'
import { Button } from '../ui'

function Command({ cmd }: { cmd: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 font-mono text-xs text-ink-100">
      <code className="overflow-x-auto whitespace-nowrap">{cmd}</code>
      <button
        type="button"
        className="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-ink-400 hover:bg-ink-800 hover:text-ink-100"
        onClick={() => {
          navigator.clipboard
            ?.writeText(cmd)
            .then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            })
            .catch(() => {})
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}

export function OllamaSetupHelp({ status, onRetry, checking }: { status: ProviderStatus; onRetry: () => void; checking: boolean }) {
  const model = AI_CONFIG.model
  return (
    <div role="alert" className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4">
      <div className="flex items-start gap-2.5">
        <AlertIcon className="mt-0.5 shrink-0 text-amber-300" width={18} height={18} />
        <div className="min-w-0 flex-1">
          {status.state === 'model-missing' ? (
            <>
              <p className="font-medium text-amber-100">Ollama is running, but the model “{model}” isn’t downloaded.</p>
              <p className="mt-1 text-sm text-ink-300">Download it once (≈2.5 GB for qwen3:4b), then check again:</p>
              <Command cmd={`ollama pull ${model}`} />
              {status.installedModels.length > 0 && (
                <p className="mt-2 text-xs text-ink-400">
                  Installed models: {status.installedModels.join(', ')}. To use one of these instead, set <code className="font-mono">VITE_AI_MODEL</code> in{' '}
                  <code className="font-mono">.env.local</code> and restart the dev server.
                </p>
              )}
            </>
          ) : (
            <>
              <p className="font-medium text-amber-100">Ollama isn’t running on this computer.</p>
              <p className="mt-1 text-sm text-ink-300">AI reports use a free model that runs locally through Ollama. To set it up:</p>
              <ol className="mt-2 space-y-2.5 text-sm text-ink-300">
                <li>
                  <span className="text-ink-100">1.</span> Install Ollama from{' '}
                  <a className="text-lime-accent underline-offset-2 hover:underline" href="https://ollama.com/download" target="_blank" rel="noreferrer">
                    ollama.com/download
                  </a>
                </li>
                <li>
                  <span className="text-ink-100">2.</span> Download the model:
                  <Command cmd={`ollama pull ${model}`} />
                </li>
                <li>
                  <span className="text-ink-100">3.</span> Start Ollama — open the Ollama app, or run:
                  <Command cmd="ollama serve" />
                </li>
              </ol>
              {status.state === 'unreachable' && status.detail && <p className="mt-2 break-words font-mono text-[11px] text-ink-400">Details: {status.detail}</p>}
            </>
          )}
          <Button variant="secondary" className="mt-3" onClick={onRetry} disabled={checking}>
            {checking ? <RefreshIcon width={14} height={14} className="animate-spin" /> : <CheckIcon width={14} height={14} />}
            {checking ? 'Checking…' : 'Check again'}
          </Button>
        </div>
      </div>
    </div>
  )
}
