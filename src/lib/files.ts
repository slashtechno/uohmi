// Storage key rules, shared by the browser and the server.
//
// Every file is uploaded once, straight from the browser, to `uploads/<nanoid>.<ext>`. A file is kept
// while a Files row points at it; unreferenced uploads older than a day are swept (see sweepAbandonedUploads).
// `receipts/…` keys predate the Files table and are kept the same way; `staging/…` keys are leftovers
// from the old parse flow and are always swept.

export const MEDIA_TYPES = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
} as const

export type MediaType = keyof typeof MEDIA_TYPES

export const ACCEPT: Record<string, string[]> = Object.fromEntries(
  Object.entries(MEDIA_TYPES).map(([type, ext]) => [type, [`.${ext}`, ...(ext === 'jpg' ? ['.jpeg'] : [])]]),
)

const TYPE_BY_EXT: Record<string, MediaType> = {
  ...Object.fromEntries(Object.entries(MEDIA_TYPES).map(([type, ext]) => [ext, type as MediaType])),
  jpeg: 'image/jpeg',
}

export const isMediaType = (type: string): type is MediaType => type in MEDIA_TYPES

/** Media type from a key's extension. We name keys ourselves, so this is trusted over storage metadata. */
export function mediaTypeOf(key: string): MediaType | undefined {
  return TYPE_BY_EXT[key.split('.').pop()?.toLowerCase() ?? '']
}

export const isPdf = (key: string) => mediaTypeOf(key) === 'application/pdf'

export const UPLOAD_KEY = /^uploads\/[\w-]{16}\.(png|jpg|webp|gif|pdf)$/

// A day, not an hour: a receipt can sit in an unsent form for a while, and sweeping it would break it.
export const UNREFERENCED_MAX_AGE_MS = 24 * 60 * 60 * 1000
