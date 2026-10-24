import { useMemo, useState } from 'react'
import type { AnalysisSummary } from '../analysis/types'
import { analyzeCoaching } from '../coaching/analyzeCoaching'
import type { Confidence, ContextPhase } from '../coaching/types'
import { ANNOTATION_KINDS, buildTrainingRecord, downloadTrainingRecord, type AnnotationKind, type DatasetSource, type ReviewerAnnotation } from '../dataset/trainingExport'
import type { AnalysisResult, FrameMeasurements } from '../types'
import { CheckIcon, XIcon } from './icons'
import { Button, Panel } from './ui'

const LABELS: Record<AnnotationKind, string> = {
  set: 'Set position', 'first-movement': 'First movement', 'toe-off': 'Toe-off', 'foot-contact': 'Foot contact',
  'max-foot-split': 'Maximum foot split', finding: 'Coach finding', other: 'Other',
}

interface Props {
  analysis: AnalysisResult
  measurements: FrameMeasurements[]
  summary: AnalysisSummary
  currentFrameIndex: number
  eventName: string
  fileName: string
  onSeekFrame: (index: number) => void
}

export function DatasetAnnotationPanel({ analysis, measurements, summary, currentFrameIndex, eventName, fileName, onSeekFrame }: Props) {
  const [open, setOpen] = useState(false)
  const [annotations, setAnnotations] = useState<ReviewerAnnotation[]>([])
  const [kind, setKind] = useState<AnnotationKind>('foot-contact')
  const [label, setLabel] = useState('')
  const [notes, setNotes] = useState('')
  const [confidence, setConfidence] = useState<Confidence>('high')
  const [source, setSource] = useState<DatasetSource>('athlete-consent')
  const [reference, setReference] = useState('')
  const [reviewer, setReviewer] = useState('')
  const [consent, setConsent] = useState(false)
  const [raceTime, setRaceTime] = useState('')
  const [wind, setWind] = useState('')
  const [error, setError] = useState<string | null>(null)
  const coaching = useMemo(() => analyzeCoaching(analysis, measurements, 'unsure' satisfies ContextPhase), [analysis, measurements])
  const frame = analysis.frames[currentFrameIndex]

  const add = () => {
    if (!frame) return
    const nextLabel = label.trim() || LABELS[kind]
    setAnnotations((items) => [...items, { id: crypto.randomUUID(), kind, frameIndex: currentFrameIndex, timeMs: frame.timeMs, label: nextLabel, confidence, notes: notes.trim() }])
    setLabel('')
    setNotes('')
  }

  const exportRecord = () => {
    setError(null)
    try {
      const record = buildTrainingRecord(analysis, measurements, summary, coaching, annotations, {
        recordId: `stride-${Date.now()}`,
        source,
        sourceReference: reference,
        reviewer,
        consentConfirmed: consent,
        event: eventName,
        raceTimeSeconds: raceTime ? Number(raceTime) : undefined,
        windMetersPerSecond: wind ? Number(wind) : undefined,
      })
      downloadTrainingRecord(record)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not export this record.')
    }
  }

  return (
    <Panel title="Training dataset" action={<Button variant="ghost" onClick={() => setOpen((value) => !value)}>{open ? 'Close' : 'Annotate clip'}</Button>}>
      {!open ? (
        <p className="text-sm leading-6 text-ink-300">Create a consent-aware training record from this analysis. The export contains pose landmarks, joint measurements, detection output, and reviewer labels—not the video file.</p>
      ) : (
        <div className="space-y-5">
          <div className="rounded-xl border border-violet-300/15 bg-violet-400/5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><p className="text-xs uppercase tracking-wider text-violet-200">Current frame</p><p className="mt-1 font-mono text-sm text-white">#{currentFrameIndex + 1} · {((frame?.timeMs ?? 0) / 1000).toFixed(2)} s</p></div>
              <span className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-ink-300">{fileName}</span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <label className="text-xs text-ink-400">Marker type<select value={kind} onChange={(e) => setKind(e.target.value as AnnotationKind)} className="mt-1 w-full rounded-lg border border-ink-600 bg-ink-800 p-2 text-sm text-white">{ANNOTATION_KINDS.map((value) => <option key={value} value={value}>{LABELS[value]}</option>)}</select></label>
              <label className="text-xs text-ink-400">Confidence<select value={confidence} onChange={(e) => setConfidence(e.target.value as Confidence)} className="mt-1 w-full rounded-lg border border-ink-600 bg-ink-800 p-2 text-sm text-white"><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label>
              <label className="text-xs text-ink-400">Label<input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={LABELS[kind]} className="mt-1 w-full rounded-lg border border-ink-600 bg-ink-800 p-2 text-sm text-white" /></label>
            </div>
            <label className="mt-3 block text-xs text-ink-400">Reviewer notes<textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="mt-1 w-full resize-y rounded-lg border border-ink-600 bg-ink-800 p-2 text-sm text-white" /></label>
            <Button variant="primary" className="mt-3" onClick={add}><CheckIcon width={15} /> Add marker at this frame</Button>
          </div>

          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-ink-400">Reviewer annotations · {annotations.length}</p>
            {annotations.length === 0 ? <p className="mt-2 text-sm text-ink-400">Step through the video and label visible events or findings.</p> : <ul className="mt-2 grid gap-2 sm:grid-cols-2">{annotations.map((item) => <li key={item.id} className="flex items-start justify-between gap-3 rounded-lg border border-white/8 bg-white/[.025] p-3"><button className="text-left" onClick={() => onSeekFrame(item.frameIndex)}><span className="block text-sm text-white">{item.label}</span><span className="font-mono text-xs text-ink-400">{(item.timeMs / 1000).toFixed(2)} s · {item.confidence}</span></button><button aria-label={`Remove ${item.label}`} onClick={() => setAnnotations((items) => items.filter((entry) => entry.id !== item.id))} className="text-ink-400 hover:text-white"><XIcon width={15} /></button></li>)}</ul>}
          </div>

          <div className="grid gap-3 rounded-xl border border-white/8 p-4 sm:grid-cols-2">
            <label className="text-xs text-ink-400">Footage source<select value={source} onChange={(e) => setSource(e.target.value as DatasetSource)} className="mt-1 w-full rounded-lg border border-ink-600 bg-ink-800 p-2 text-sm text-white"><option value="athlete-consent">Athlete consent</option><option value="self-recorded">Self-recorded</option><option value="licensed">Licensed footage</option><option value="research-dataset">Licensed research dataset</option></select></label>
            <label className="text-xs text-ink-400">Source or consent reference<input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Release ID, license, or dataset URL" className="mt-1 w-full rounded-lg border border-ink-600 bg-ink-800 p-2 text-sm text-white" /></label>
            <label className="text-xs text-ink-400">Reviewer<input value={reviewer} onChange={(e) => setReviewer(e.target.value)} placeholder="Name or reviewer ID" className="mt-1 w-full rounded-lg border border-ink-600 bg-ink-800 p-2 text-sm text-white" /></label>
            <div className="grid grid-cols-2 gap-2"><label className="text-xs text-ink-400">Official 100 m time<input type="number" min="8" max="40" step="0.01" value={raceTime} onChange={(e) => setRaceTime(e.target.value)} placeholder="seconds" className="mt-1 w-full rounded-lg border border-ink-600 bg-ink-800 p-2 text-sm text-white" /></label><label className="text-xs text-ink-400">Wind<input type="number" min="-10" max="10" step="0.1" value={wind} onChange={(e) => setWind(e.target.value)} placeholder="m/s" className="mt-1 w-full rounded-lg border border-ink-600 bg-ink-800 p-2 text-sm text-white" /></label></div>
            <label className="flex items-start gap-2 text-sm text-ink-300 sm:col-span-2"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 accent-lime-accent" /><span>I confirm that I have the athlete’s consent or sufficient rights to use this footage and derived pose data for model development.</span></label>
            {error && <p role="alert" className="text-sm text-rose-300 sm:col-span-2">{error}</p>}
            <div className="sm:col-span-2"><Button variant="primary" onClick={exportRecord} disabled={!consent}>Export training JSON</Button><p className="mt-2 text-xs text-ink-400">Exported locally. No video or dataset record is uploaded by StrideLab.</p></div>
          </div>
        </div>
      )}
    </Panel>
  )
}
