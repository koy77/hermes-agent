import { useStore } from '@nanostores/react'
import { useMemo, useState } from 'react'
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
  sessionTitleOf,
  type TopicGroup
} from './intro-topics'

type OpenSession = (sessionId: string, event: ReactMouseEvent<HTMLButtonElement>) => void

const API_SOURCE = 'api_server'

/**
 * Recent sessions on the empty chat, grouped by theme, with the API server's
 * last requests as the first (bolder) accordion above them.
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
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [apiOpen, setApiOpen] = useState(false)

  if (groups.length === 0 && apiSessions.length === 0) {
    return null
  }

  return (
    <div
      className="pointer-events-auto mt-6 w-full max-w-[640px] text-left"
      data-slot="intro-groups"
    >
      {apiSessions.length > 0 && (
        <section className="mb-3 border-b-2 border-border/80" data-slot="intro-api-section">
          <button
            aria-expanded={apiOpen}
            className="flex w-full items-center gap-2 rounded-md px-1 py-3 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setApiOpen(open => !open)}
            type="button"
          >
            <Chevron
              className={cn('size-3.5 shrink-0 text-foreground/70 transition-transform', apiOpen && 'rotate-90')}
            />
            <span className="shrink-0 text-[14px] font-bold tracking-[0.02em] text-foreground">API</span>
            <span className="shrink-0 text-[12px] font-semibold tabular-nums text-foreground/70">
              {apiSessions.length}
            </span>
            <span className="shrink-0 text-[12px] font-semibold tabular-nums text-foreground/70">
              {relativeTime(sessionRecency(apiSessions[0]) * 1000)}
            </span>
          </button>

          {apiOpen ? (
            <div className="pb-2 pl-5">
              {apiSessions.map(session => (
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
          ) : null}
        </section>
      )}

      {groups.length > 0 && (
        <div className="border-t border-border/60">
          {groups.map(group => (
            <TopicSection
              group={group}
              key={group.key}
              onOpen={onOpen}
              onToggle={() => setOpenKey(openKey === group.key ? null : group.key)}
              open={openKey === group.key}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function TopicSection({
  group,
  onOpen,
  onToggle,
  open
}: {
  group: TopicGroup
  onOpen?: OpenSession
  onToggle: () => void
  open: boolean
}) {
  const latest = group.sessions[0]

  return (
    <section className="border-b border-border/60">
      <button
        aria-expanded={open}
        className="flex w-full items-center gap-2 rounded-md px-1 py-2.5 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onToggle}
        type="button"
      >
        <Chevron className={cn('size-3 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} />
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">{group.label}</span>
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{group.sessions.length}</span>
        <span className="w-16 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
          {relativeTime(sessionRecency(latest) * 1000)}
        </span>
      </button>

      {open ? (
        <div className="pb-2 pl-5">
          {group.sessions.map(session => (
            <button
              className="flex w-full items-baseline gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              key={session.id}
              onClick={event => onOpen?.(session.id, event)}
              type="button"
            >
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-foreground/85">{sessionTitleOf(session)}</span>
              <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                {relativeTime(sessionRecency(session) * 1000)}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </section>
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
