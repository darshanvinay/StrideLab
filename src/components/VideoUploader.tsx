import { useId, useState, type DragEvent } from 'react'
import { formatBytes, formatTime } from '../lib/format'
import { ACCEPT_ATTRIBUTE, MAX_FILE_SIZE_MB } from '../lib/validateVideo'
import { AlertIcon, UploadIcon, VideoIcon, XIcon } from './icons'
import { Button } from './ui'

interface VideoUploaderProps {
  file: File | null
  url: string | null
  error: string | null
  onSelect: (file: File) => void
  onRemove: () => void
  onPreviewError: (message: string) => void
  disabled?: boolean
}

export function VideoUploader({ file, url, error, onSelect, onRemove, onPreviewError, disabled }: VideoUploaderProps) {
  const inputId = useId()
  const [dragging, setDragging] = useState(false)
  const [meta, setMeta] = useState<{ url: string; duration: number; width: number; height: number } | null>(null)
  const currentMeta = meta && meta.url === url ? meta : null

  const handleFiles = (files: FileList | null) => {
    const selected = files?.[0]
    if (selected) onSelect(selected)
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    if (!disabled) handleFiles(e.dataTransfer.files)
  }

  const errorBox = error && (
    <div role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-200">
      <AlertIcon className="mt-0.5 shrink-0 text-red-400" width={16} height={16} />
      <span>{error}</span>
    </div>
  )

  if (file && url) {
    return (
      <div>
        <div className="overflow-hidden rounded-xl border border-ink-700 bg-black">
          <video
            key={url}
            src={url}
            controls
            playsInline
            muted
            preload="metadata"
            className="mx-auto max-h-[46vh] w-full object-contain"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget
              setMeta({ url, duration: v.duration, width: v.videoWidth, height: v.videoHeight })
            }}
            onError={() => onPreviewError('Your browser could not decode this video. Try converting it to MP4 (H.264).')}
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink-700 bg-ink-800 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <VideoIcon className="shrink-0 text-lime-accent" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink-100" title={file.name}>
                {file.name}
              </p>
              <p className="font-mono text-xs text-ink-400">
                {formatBytes(file.size)}
                {currentMeta && Number.isFinite(currentMeta.duration) && ` · ${formatTime(currentMeta.duration)}`}
                {currentMeta && ` · ${currentMeta.width}×${currentMeta.height}`}
              </p>
            </div>
          </div>
          <Button variant="ghost" onClick={onRemove} disabled={disabled} aria-label="Remove video and choose another">
            <XIcon width={16} height={16} /> Remove
          </Button>
        </div>
        {errorBox}
      </div>
    )
  }

  return (
    <div>
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault()
          if (!disabled) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors focus-within:border-lime-accent ${
          dragging ? 'border-lime-accent bg-lime-accent/5' : 'border-ink-600 bg-ink-800/50 hover:border-ink-400'
        }`}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-ink-700 text-lime-accent">
          <UploadIcon width={22} height={22} />
        </span>
        <span className="mt-4 text-base font-medium text-ink-100">
          {dragging ? 'Drop to add video' : 'Drag & drop a sprint video'}
        </span>
        <span className="mt-1 text-sm text-ink-400">
          or <span className="text-lime-accent underline-offset-2 hover:underline">browse your device</span>
        </span>
        <span className="mt-4 text-xs text-ink-400">MP4, WebM or MOV · up to {MAX_FILE_SIZE_MB} MB</span>
        <input
          id={inputId}
          type="file"
          accept={ACCEPT_ATTRIBUTE}
          className="sr-only"
          disabled={disabled}
          onChange={(e) => {
            handleFiles(e.target.files)
            // Allow re-selecting the same file after removing it.
            e.target.value = ''
          }}
        />
      </label>
      <p className="mt-2 text-xs text-ink-400">
        The {MAX_FILE_SIZE_MB} MB limit keeps in-browser processing responsive. Trim long recordings to the stretch you want to review.
      </p>
      {errorBox}
    </div>
  )
}
