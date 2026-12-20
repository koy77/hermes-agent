import { Codecs, persistentAtom } from '@/lib/persisted'
import type { SessionInfo } from '@/types/hermes'

/**
 * Desktop-local record of when the user last OPENED each conversation, in
 * epoch milliseconds, keyed by the durable lineage-root id so a compression
 * rotation keeps the timestamp. The empty-chat recent cells order themselves
 * by this ("the chats I last opened"), which is not the same as the last
 * message activity the backend stamps.
 *
 * Bounded to the newest MAX_ENTRIES keys so the map never grows unbounded.
 */
const MAX_ENTRIES = 300

function newestEntries(entries: [string, number][]): Record<string, number> {
  return Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, MAX_ENTRIES))
}

function sanitize(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }

  const entries = Object.entries(value as Record<string, unknown>).filter(
    (entry): entry is [string, number] =>
      typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0
  )

  return newestEntries(entries)
}

export const $sessionLastOpenedAt = persistentAtom<Record<string, number>>(
  'hermes.desktop.sessionLastOpened',
  {},
  Codecs.json(sanitize)
)

/** Durable key for the last-opened map: the compression-lineage root when the
 *  row is a continuation tip, else the row's own id. */
export function sessionOpenedKey(session: Pick<SessionInfo, '_lineage_root_id' | 'id'>): string {
  return session._lineage_root_id ?? session.id
}

/** Remember that the user opened this conversation at `now` (epoch ms). */
export function noteSessionOpened(key: null | string | undefined, now = Date.now()): void {
  if (!key) {
    return
  }

  const prev = $sessionLastOpenedAt.get()

  $sessionLastOpenedAt.set(
    newestEntries(
      Object.entries({ ...prev, [key]: now }) as [string, number][]
    )
  )
}
