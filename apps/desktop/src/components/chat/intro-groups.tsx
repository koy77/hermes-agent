import { useStore } from '@nanostores/react'
import { Fragment, useMemo, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { useInRouterContext, useNavigate } from 'react-router'

import { filterSessionsByProfileScope } from '@/app/chat/sidebar/profile-scope'
import { openSessionFromPicker, openSessionIntentFromModifiers } from '@/app/open-session'
import { normalizeSessionSource } from '@/lib/session-source'
import { relativeTime } from '@/lib/time'
import { cn } from '@/lib/utils'
import { $activeGatewayProfile } from '@/store/profile'
import { $messagingSessions, $sessions } from '@/store/session'
import type { SessionInfo } from '@/types/hermes'

import {
  API_SESSIONS_LIMIT,
  buildTopicGroups,
  isListableSession,
  sessionRecency,
  sessionTitleOf
} from './intro-topics'

type OpenSession = (sessionId: string, event: ReactMouseEvent<HTMLButtonElement>) => void

const API_SOURCE = 'api_server'
const API_TILE_KEY = 'api'
const TILE_COLUMNS = 3

interface Tile {
  key: string
  label: string
  sessions: SessionInfo[]
  latest: number
  api?: boolean
}

/**
 * Recent sessions on the empty chat, grouped by theme. The API server's last
 * requests and the topic groups sit as tiles in a three-column grid; clicking
 * a tile opens its chat list under that tile's row (click again to close).
 *
 * `Intro` renders this below the recent-cells row. It reads the same
 * `$sessions` / `$messagingSessions` atoms the sidebar does, so there is no
 * extra fetch and no new backend surface.
 */
export function IntroGroups() {
  const inRouter = useInRouterContext()

  // `useNavigate` throws outside a router, and `intro.test.tsx` renders Intro
  // without one. Split the hook off into a component that only mounts when a
  // router exists, rather than calling it conditionally.
  return inRouter ? <RoutedIntroGroups /> : <IntroGroupsList />
}

function RoutedIntroGroups() {
  const navigate = useNavigate()

  const open: OpenSession = (sessionId, event) => {
    openSessionFromPicker(sessionId, navigate, openSessionIntentFromModifiers(event, 'in-place'))
  }

  return <IntroGroupsList onOpen={open} />
}

function IntroGroupsList({ onOpen }: { onOpen?: OpenSession }) {
  const sessions = useStore($sessions)
  const messagingSessions = useStore($messagingSessions)
  // `$sessions` is the unified cross-profile pool (a profile switch keeps rows
  // of other profiles alive via pins, open tabs and the merge), and the
  // sidebar's "All profiles" toggle widens it further. The start page belongs
  // to the profile the window is actually in, so scope it to that profile
  // ALWAYS — a cross-profile soup hides which context a session came from.
  const profile = useStore($activeGatewayProfile)
  const groups = useMemo(
    () => buildTopicGroups(filterSessionsByProfileScope(sessions, profile)),
    [sessions, profile]
  )
  // The sidebar's "API" section: sessions that arrived through the API server,
  // newest first, capped to the last 50 requests.
  const apiSessions = useMemo<SessionInfo[]>(
    () =>
      filterSessionsByProfileScope(messagingSessions, profile)
        .filter(session => normalizeSessionSource(session.source) === API_SOURCE)
        .filter(isListableSession)
        .slice()
        .sort((a, b) => sessionRecency(b) - sessionRecency(a))
        .slice(0, API_SESSIONS_LIMIT),
    [messagingSessions, profile]
  )
  const tiles = useMemo<Tile[]>(() => {
    const next: Tile[] = []

    if (apiSessions.length > 0) {
      next.push({
        api: true,
        key: API_TILE_KEY,
        label: 'API',
        latest: sessionRecency(apiSessions[0]),
        sessions: apiSessions
      })
    }

    for (const group of groups) {
      next.push(group)
    }

    return next
  }, [groups, apiSessions])
  const [openKey, setOpenKey] = useState<string | null>(null)
  const active = tiles.find(tile => tile.key === openKey) ?? null
  const activeRow = active ? Math.floor(tiles.indexOf(active) / TILE_COLUMNS) : -1

  if (tiles.length === 0) {
    return null
  }

  return (
    <div
      className="pointer-events-auto mt-6 w-full max-w-[640px] text-left"
      data-slot="intro-groups"
    >
      <div className="grid grid-cols-3 gap-2" data-slot="intro-group-tiles">
        {tiles.map((tile, index) => {
          const rowEnd =
            index % TILE_COLUMNS === TILE_COLUMNS - 1 || index === tiles.length - 1

          return (
            <Fragment key={tile.key}>
              <TopicTile
                onToggle={() => setOpenKey(openKey === tile.key ? null : tile.key)}
                open={openKey === tile.key}
                tile={tile}
              />
              {active && rowEnd && activeRow === Math.floor(index / TILE_COLUMNS) ? (
                <div className="col-span-3">
                  <GroupList onOpen={onOpen} tile={active} />
                </div>
              ) : null}
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}

function TopicTile({ onToggle, open, tile }: { onToggle: () => void; open: boolean; tile: Tile }) {
  return (
    <button
      aria-expanded={open}
      className={cn(
        'flex min-h-[52px] min-w-0 flex-col justify-between gap-1.5 rounded-lg border border-border/60 bg-background/40 px-2.5 py-2 text-left transition-colors',
        'hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        open && 'border-primary/40 bg-accent/25'
      )}
      data-slot={tile.api ? 'intro-api-tile' : 'intro-group-tile'}
      onClick={onToggle}
      title={tile.label}
      type="button"
    >
      <span className="flex min-w-0 items-start gap-1.5">
        <Chevron
          className={cn(
            'mt-[3px] size-3 shrink-0 text-muted-foreground transition-transform',
            open && 'rotate-90'
          )}
        />
        <span
          className={cn(
            'line-clamp-2 min-w-0 flex-1 text-[12.5px] leading-[1.25] text-foreground/85',
            tile.api && 'font-bold tracking-[0.02em] text-foreground'
          )}
        >
          {tile.label}
        </span>
      </span>
      <span className="flex items-baseline justify-between gap-2 pl-[18px] text-[10.5px] tabular-nums text-muted-foreground">
        <span className={cn('text-foreground/70', tile.api ? 'font-semibold' : 'font-medium')}>
          {tile.sessions.length}
        </span>
        <span>{relativeTime(tile.latest * 1000)}</span>
      </span>
    </button>
  )
}

function GroupList({ onOpen, tile }: { onOpen?: OpenSession; tile: Tile }) {
  return (
    <div
      className="rounded-lg border border-border/60 bg-background/40"
      data-slot={tile.api ? 'intro-api-list' : 'intro-group-list'}
    >
      <div className="flex items-baseline gap-2 border-b border-border/50 px-3 py-2">
        <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-foreground/85">
          {tile.label}
        </span>
        <span className="shrink-0 text-[10.5px] tabular-nums text-muted-foreground">
          {tile.sessions.length}
        </span>
      </div>
      <div className="max-h-[260px] overflow-y-auto p-1.5" data-slot="intro-group-list-rows">
        {tile.sessions.map(session => (
          <button
            className="flex w-full items-baseline gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            key={session.id}
            onClick={event => onOpen?.(session.id, event)}
            type="button"
          >
            <span className="min-w-0 flex-1 truncate text-[12.5px] text-foreground/85">
              {sessionTitleOf(session)}
            </span>
            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
              {relativeTime(sessionRecency(session) * 1000)}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

function Chevron({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      viewBox="0 0 12 12"
    >
      <path d="M4.5 2.5 8 6l-3.5 3.5" />
    </svg>
  )
}
