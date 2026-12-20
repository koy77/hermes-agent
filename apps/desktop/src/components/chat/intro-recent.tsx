import { useStore } from '@nanostores/react'
import { useEffect, useMemo, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { useInRouterContext, useNavigate } from 'react-router'

import { filterSessionsByProfileScope } from '@/app/chat/sidebar/profile-scope'
import { openSessionFromPicker, openSessionIntentFromModifiers } from '@/app/open-session'
import { cn } from '@/lib/utils'
import { $activeGatewayProfile } from '@/store/profile'
import { $sessions } from '@/store/session'

import { formatWorkDuration, recentSessions, sessionTitleOf, sessionWorkSeconds } from './intro-topics'

type OpenSession = (sessionId: string, event: ReactMouseEvent<HTMLButtonElement>) => void

const TICK_MS = 20_000

/**
 * The last five chats as five heading cells — what the empty chat shows where
 * the wordmark used to sit. Each cell opens its session and carries a counter
 * of how long the session has been working (live ones keep counting).
 *
 * Reads the same `$sessions` atom as the sidebar, scoped to the active profile.
 */
export function IntroRecent() {
  const inRouter = useInRouterContext()

  return inRouter ? <RoutedIntroRecent /> : <IntroRecentCells />
}

function RoutedIntroRecent() {
  const navigate = useNavigate()

  const open: OpenSession = (sessionId, event) => {
    openSessionFromPicker(sessionId, navigate, openSessionIntentFromModifiers(event, 'in-place'))
  }

  return <IntroRecentCells onOpen={open} />
}

function IntroRecentCells({ onOpen }: { onOpen?: OpenSession }) {
  const sessions = useStore($sessions)
  const profile = useStore($activeGatewayProfile)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const cells = useMemo(
    () => recentSessions(filterSessionsByProfileScope(sessions, profile)),
    [sessions, profile]
  )

  const live = cells.some(cell => cell.is_active)

  // The counter is in minutes, so a 20 s beat is enough to keep it moving
  // without waking the page every second. Stops while nothing is running.
  useEffect(() => {
    if (!live) {
      return
    }

    const timer = window.setInterval(() => setNowMs(Date.now()), TICK_MS)

    return () => window.clearInterval(timer)
  }, [live])

  if (cells.length === 0) {
    return null
  }

  return (
    <div className="pointer-events-auto mt-1 w-full max-w-[640px]" data-slot="intro-recent">
      <div className="grid grid-cols-5 gap-2">
        {cells.map(session => {
          const active = Boolean(session.is_active)

          return (
            <button
              className={cn(
                'group flex h-[64px] min-w-0 flex-col justify-between rounded-lg border border-border/60 bg-background/40 px-2.5 py-2 text-left transition-colors',
                'hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active && 'border-primary/40'
              )}
              data-slot="intro-recent-cell"
              key={session.id}
              onClick={event => onOpen?.(session.id, event)}
              title={sessionTitleOf(session)}
              type="button"
            >
              <span className="line-clamp-2 min-w-0 text-[11.5px] leading-[1.3] text-foreground/85">
                {sessionTitleOf(session)}
              </span>
              <span className="flex items-center gap-1.5 text-[10.5px] tabular-nums text-muted-foreground">
                {active ? <span aria-hidden="true" className="inline-block size-1.5 shrink-0 rounded-full bg-primary" /> : null}
                {formatWorkDuration(sessionWorkSeconds(session, nowMs))}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
