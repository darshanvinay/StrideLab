export const MAX_FILE_SIZE_MB = 50
export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024

const EXTENSION_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  ogv: 'video/ogg',
  ogg: 'video/ogg',
}

export const ACCEPT_ATTRIBUTE = 'video/mp4,video/webm,video/quicktime,video/ogg,.mp4,.m4v,.webm,.mov,.ogv'

export function mimeTypeOf(file: File): string {
  if (file.type) return file.type
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return EXTENSION_TYPES[ext] ?? ''
}

/** Returns a user-facing error message, or null if the file looks like a playable video. */
export function validateVideoFile(file: File): string | null {
  const type = mimeTypeOf(file)
  if (!type.startsWith('video/')) {
    return `“${file.name}” is not a video file. Please choose an MP4, WebM or MOV clip.`
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1)
    return `This video is ${sizeMb} MB. The limit is ${MAX_FILE_SIZE_MB} MB — trim the clip to just the section you want to analyze.`
  }
  if (file.size === 0) return 'This file is empty.'
  // canPlayType is a hint ('' = definitely not); actual decoding is confirmed by the preview player.
  if (document.createElement('video').canPlayType(type) === '' && type !== 'video/quicktime') {
    return `Your browser can’t play ${type} files. Try converting the clip to MP4 (H.264).`
  }
  return null
}
