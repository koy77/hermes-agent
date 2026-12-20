import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { hermesApi } from '@/hermes'
import { Activity, Archive, Box, GitBranch, RefreshCw, ShieldLock } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { confirm } from '@/store/confirm'
import { notify, notifyError } from '@/store/notifications'

import { ListRow, Pill, SectionHeading, SettingsContent } from './primitives'
import { QuickModelsSettings } from './quick-models-settings'

// ── wire shapes (see ~/.hermes/plugins/ops/dashboard/plugin_api.py) ─────────

interface OpCommit {
  sha: string
  short: string
  ts: number
  subject: string
  files: number
  added: number
  removed: number
  live: boolean | null
}

interface OpsState {
  generated_at: number
  home: string
  modifications: {
    checkout: string
    branch: string
    head: string
    build_sha: string
    version: string
    dirty: boolean
    ahead: number
    behind: number
    count: number
    error?: string
    commits: OpCommit[]
  }
  outside: { plugins: string[]; skills: number; hooks: string[]; profiles: string[] }
  runtime: {
    state: string
    pid: number | null
    uptime_seconds: number | null
    version: string
    code_sha: string
    active_agents: number | null
    profiles: string[]
    session_store: string | null
    api_server: string | null
    api_listener: string | null
    log: string
  }
  updates: {
    local_ahead: number | null
    local_behind: number | null
    main_ahead: number | null
    main_behind: number | null
    upstream_checked_at: number | null
    error?: string
  }
  storage: {
    status?: 'pending' | 'ready'
    stale?: boolean
    error?: string
    total: number
    dirs: { name: string; bytes: number }[]
  }
}

interface HygieneCategory {
  name: string
  before: number
  after: number
  deleted: number
  freed: number
  rule: string
}

interface HygieneReport {
  available: boolean
  running: boolean
  script: string
  last: {
    ts?: number
    tier?: string
    applied?: boolean
    rate_limited?: boolean
    total_before?: number
    total_after?: number
    freed?: number
    categories?: HygieneCategory[]
  }
  history: { ts: number; tier: string; freed: number; applied: boolean }[]
  next_apply_at: number
}

// ── formatting ──────────────────────────────────────────────────────────────

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB']

function bytes(value: number): string {
  let n = value
  let unit = 0

  while (n >= 1024 && unit < UNITS.length - 1) {
    n /= 1024
    unit += 1
  }

  return `${n >= 100 || unit === 0 ? Math.round(n) : n.toFixed(1)} ${UNITS[unit]}`
}

function duration(seconds: number | null): string {
  if (seconds === null) {
    return '—'
  }

  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)

  if (days) {
    return `${days}d ${hours}h`
  }

  return hours ? `${hours}h ${minutes}m` : `${minutes}m`
}

function when(ts: number | null): string {
  if (!ts) {
    return 'never'
  }

  return new Date(ts * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

// ── page ────────────────────────────────────────────────────────────────────

type DiffState = { text?: string; truncated?: boolean; error?: string; loading?: boolean }

/**
 * Settings ▸ Modifications: what this install actually carries — local patches
 * on the checkout, everything that lives outside it, gateway runtime, update
 * drift and disk usage. Data comes from the `ops` plugin's
 * `/api/plugins/ops/state`; the page owns no state of its own.
 */
export function OpsSettings() {
  const [state, setState] = useState<OpsState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [diffs, setDiffs] = useState<Record<string, DiffState>>({})
  const [pruning, setPruning] = useState(false)
  const [hygiene, setHygiene] = useState<HygieneReport | null>(null)
  const [guardBusy, setGuardBusy] = useState(false)
  const polled = useRef(0)

  const load = useCallback(async (refresh = false) => {
    setBusy(true)

    try {
      const next = await hermesApi<OpsState>({ path: `/api/plugins/ops/state${refresh ? '?refresh=1' : ''}` })

      setState(next)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }, [])

  const loadHygiene = useCallback(async () => {
    try {
      setHygiene(await hermesApi<HygieneReport>({ path: '/api/plugins/ops/hygiene' }))
    } catch {
      setHygiene(null)
    }
  }, [])

  useEffect(() => {
    void load()
    void loadHygiene()
  }, [load, loadHygiene])

  // The guard walks ~/.hermes off the request path; follow it while it runs.
  useEffect(() => {
    if (!hygiene?.running) {
      return
    }

    const timer = window.setTimeout(() => void loadHygiene(), 2000)

    return () => window.clearTimeout(timer)
  }, [hygiene?.running, loadHygiene])

  // The storage walk runs off the request path; follow it until it lands.
  useEffect(() => {
    if (state?.storage.status !== 'pending' || polled.current > 20) {
      return
    }

    const timer = window.setTimeout(() => {
      polled.current += 1
      void load()
    }, 1500)

    return () => window.clearTimeout(timer)
  }, [state?.storage.status, load])

  const toggleDiff = async (commit: OpCommit) => {
    const current = diffs[commit.sha]

    if (current?.text || current?.error) {
      setDiffs(prev => {
        const next = { ...prev }

        delete next[commit.sha]

        return next
      })

      return
    }

    setDiffs(prev => ({ ...prev, [commit.sha]: { loading: true } }))

    try {
      const result = await hermesApi<{ diff: string; truncated: boolean }>({
        path: `/api/plugins/ops/modification/${commit.sha}`
      })

      setDiffs(prev => ({ ...prev, [commit.sha]: { text: result.diff || '(empty diff)', truncated: result.truncated } }))
    } catch (err) {
      setDiffs(prev => ({
        ...prev,
        [commit.sha]: { error: err instanceof Error ? err.message : String(err) }
      }))
    }
  }

  const runGuard = async (dryRun: boolean) => {
    if (!dryRun) {
      const ok = await confirm({
        confirmLabel: 'Clean now',
        destructive: true,
        title: 'Run the disk guard and delete disposable files?',
        description: 'Request dumps, idle scratch dirs, package caches and oversized logs. Sessions, memories, skills, plugins, config and browser profiles are never touched.'
      })

      if (!ok) {
        return
      }
    }

    setGuardBusy(true)

    try {
      await hermesApi({
        method: 'POST',
        path: `/api/plugins/ops/hygiene/run?dry_run=${dryRun ? 1 : 0}`
      })
      await loadHygiene()
      void load(true)
    } catch (err) {
      notifyError(err, 'Could not run the disk guard')
    } finally {
      setGuardBusy(false)
    }
  }

  const pruneLogs = async () => {
    const ok = await confirm({
      confirmLabel: 'Prune logs',
      destructive: true,
      title: 'Truncate gateway logs older than 7 days?',
      description: 'Only ~/.hermes/logs/*.log are touched. The files stay in place; their content is dropped.'
    })

    if (!ok) {
      return
    }

    setPruning(true)

    try {
      const result = await hermesApi<{ freed_bytes: number; files: string[] }>({
        path: '/api/plugins/ops/actions/prune-logs',
        method: 'POST'
      })

      notify({
        message: result.files.length
          ? `Pruned ${result.files.length} log file(s), freed ${bytes(result.freed_bytes)}`
          : 'No logs older than 7 days',
        title: 'Logs'
      })
      void load(true)
    } catch (err) {
      notifyError(err, 'Could not prune logs')
    } finally {
      setPruning(false)
    }
  }

  const mods = state?.modifications
  const storage = state?.storage
  const storageMax = useMemo(() => Math.max(1, ...(storage?.dirs ?? []).map(d => d.bytes)), [storage])

  const refreshButton = (
    <Button disabled={busy} onClick={() => void load(true)} size="sm" variant="outline">
      <RefreshCw className={cn(busy && 'animate-spin')} />
      Refresh
    </Button>
  )

  if (error && !state) {
    return (
      <SettingsContent>
        <div className="pt-6">
          <EmptyState
            description="Enable the plugin and hit Retry: hermes plugins enable ops"
            title="Ops backend is off"
          />
          <div className="mt-4 flex justify-center">
            <Button onClick={() => void load()} size="sm" variant="outline">
              Retry
            </Button>
          </div>
          <p className="mt-4 text-center font-mono text-[0.68rem] text-muted-foreground/60">{error}</p>
        </div>
      </SettingsContent>
    )
  }

  if (!state || !mods) {
    return (
      <SettingsContent>
        <div className="pt-6 text-sm text-muted-foreground">Reading this install…</div>
      </SettingsContent>
    )
  }

  const runtime = state.runtime
  const updates = state.updates

  return (
    <SettingsContent>
      <div className="flex items-start gap-3 pt-1">
        <div className="min-w-0">
          <h1 className="text-base font-semibold">Modifications</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            What this Hermes actually carries: {mods.count} patch(es) on <code>{mods.branch || 'local'}</code>, the
            pieces that live outside the checkout, gateway runtime, update drift and disk.
          </p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">{refreshButton}</div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[0.7rem] text-muted-foreground">
        <Pill tone={runtime.state === 'running' ? 'success' : 'warn'}>
          gateway {runtime.state}
          {runtime.pid ? ` · pid ${runtime.pid}` : ''}
        </Pill>
        <Pill tone="muted">
          build {mods.version} · {mods.build_sha || 'unknown'}
        </Pill>
        <Pill tone={mods.dirty ? 'warn' : 'muted'}>
          {mods.dirty ? 'checkout has uncommitted changes' : 'checkout clean'}
        </Pill>
        <Pill tone="muted">{mods.ahead} ahead · {mods.behind} behind main</Pill>
        {storage?.status === 'ready' && <Pill tone="muted">{bytes(storage.total)} in {state.home}</Pill>}
      </div>

      <QuickModelsSettings />

      <div className="mt-6">
        <SectionHeading
          icon={GitBranch}
          meta={mods.count ? `${mods.count} commit(s) · ${mods.checkout}` : mods.checkout}
          title="Local patches"
        />

        {mods.error && <p className="text-xs text-(--ui-text-tertiary)">{mods.error}</p>}

        {!mods.commits.length && !mods.error && (
          <p className="text-xs text-muted-foreground">No commits on top of main — a stock install.</p>
        )}

        {mods.commits.map(commit => {
          const diff = diffs[commit.sha]

          return (
            <ListRow
              action={
                <>
                  <Pill tone={commit.live === false ? 'warn' : commit.live ? 'success' : 'muted'}>
                    {commit.live === false ? 'needs rebuild' : commit.live ? 'live' : 'unknown'}
                  </Pill>
                  <Button onClick={() => void toggleDiff(commit)} size="xs" variant="outline">
                    {diff?.text || diff?.error ? 'Hide' : 'Diff'}
                  </Button>
                </>
              }
              below={
                diff ? (
                  <div className="mt-2 max-h-72 overflow-auto rounded-md border border-(--ui-stroke-secondary) bg-(--ui-bg-tertiary) p-2">
                    {diff.loading && <span className="text-xs text-muted-foreground">Loading diff…</span>}
                    {diff.error && <span className="text-xs text-destructive">{diff.error}</span>}
                    {diff.text && (
                      <pre className="whitespace-pre-wrap break-words font-mono text-[0.68rem] leading-5">{diff.text}</pre>
                    )}
                    {diff.truncated && <span className="text-[0.68rem] text-muted-foreground">… truncated</span>}
                  </div>
                ) : undefined
              }
              description={`${commit.short} · ${commit.files} file(s) · +${commit.added} −${commit.removed}`}
              title={commit.subject}
              wide
            />
          )
        })}
      </div>

      <div className="mt-6">
        <SectionHeading icon={Box} title="Outside the checkout" />
        <ListRow
          description={state.outside.plugins.join(' · ') || 'none enabled'}
          title={`Plugins (${state.outside.plugins.length})`}
        />
        <ListRow description="SKILL.md files under ~/.hermes/skills" title={`Skills (${state.outside.skills})`} />
        <ListRow description={state.outside.hooks.join(' · ') || 'none'} title={`Hooks (${state.outside.hooks.length})`} />
        <ListRow description={state.outside.profiles.join(' · ')} title={`Profiles (${state.outside.profiles.length})`} />
      </div>

      <div className="mt-6">
        <SectionHeading icon={Activity} title="Runtime" />
        <ListRow
          action={<span className="font-mono text-xs">{runtime.session_store ?? '—'}</span>}
          description={`${runtime.profiles.join(' · ') || 'no profiles reported'}${runtime.active_agents !== null ? ` · ${runtime.active_agents} active agent(s)` : ''}`}
          title="Gateway"
        />
        <ListRow
          action={<span className="font-mono text-xs">{runtime.api_server ?? '—'}</span>}
          description={runtime.api_listener ?? ''}
          title="API server"
        />
        <ListRow
          action={<span className="font-mono text-xs">{duration(runtime.uptime_seconds)}</span>}
          description={runtime.log}
          title="Uptime · log"
        />
      </div>

      <div className="mt-6">
        <SectionHeading icon={RefreshCw} title="Updates" />
        <ListRow
          action={
            <Pill tone={updates.main_behind ? 'warn' : 'success'}>
              {updates.main_behind ? `${updates.main_behind} behind upstream` : 'up to date'}
            </Pill>
          }
          description={`local vs main: ${updates.local_ahead ?? '—'} ahead · ${updates.local_behind ?? '—'} behind`}
          title="Fork drift"
        />
        <ListRow
          action={<span className="font-mono text-xs">{updates.main_ahead ?? '—'} ahead</span>}
          description={`origin of main@{updates.upstream_checked_at ? when(updates.upstream_checked_at) : 'last fetch'}`}
          title="main vs upstream"
        />
        <p className="mt-1 text-[0.68rem] text-muted-foreground/70">
          Updates run through <code>hermes update</code>; this page only reports drift.
        </p>
      </div>

      <div className="mt-6">
        <SectionHeading
          aside={
            <Button disabled={pruning || storage?.status === 'pending'} onClick={() => void pruneLogs()} size="xs" variant="outline">
              Prune logs
            </Button>
          }
          icon={Archive}
          meta={storage?.status === 'pending' ? 'counting…' : storage?.error ? storage.error : `${bytes(storage?.total ?? 0)} total`}
          title="Storage"
        />
        {storage?.status === 'pending' && <p className="text-xs text-muted-foreground">Walking ~/.hermes…</p>}
        {storage?.dirs.map(dir => (
          <div className="py-1.5" key={dir.name}>
            <div className="flex items-baseline gap-3 text-[length:var(--conversation-text-font-size)]">
              <span className="min-w-0 truncate">{dir.name}</span>
              <span className="ml-auto font-mono text-xs text-muted-foreground">{bytes(dir.bytes)}</span>
            </div>
            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-(--ui-bg-tertiary)">
              <div className="h-full rounded-full bg-(--ui-text-tertiary)" style={{ width: `${Math.max(2, (dir.bytes / storageMax) * 100)}%` }} />
            </div>
          </div>
        ))}
        {storage?.stale && <p className="mt-1 text-[0.68rem] text-muted-foreground/60">recounting in the background…</p>}
      </div>

      <div className="mt-6">
        <SectionHeading
          aside={
            <div className="flex items-center gap-1.5">
              <Button
                disabled={guardBusy || Boolean(hygiene?.running) || hygiene?.available === false}
                onClick={() => void runGuard(true)}
                size="xs"
                variant="outline"
              >
                Dry run
              </Button>
              <Button
                disabled={guardBusy || Boolean(hygiene?.running) || hygiene?.available === false}
                onClick={() => void runGuard(false)}
                size="xs"
                variant="secondary"
              >
                Clean now
              </Button>
            </div>
          }
          icon={ShieldLock}
          meta={
            hygiene?.running
              ? 'running…'
              : hygiene?.last?.ts
                ? `${hygiene.last.tier} · ${when(hygiene.last.ts)} · ${hygiene.last.applied ? 'applied' : 'dry run'}`
                : 'no runs yet'
          }
          title="Hygiene"
        />

        <p className="mb-2 text-xs text-muted-foreground">
          Tiered retention over disposable files only — request dumps, idle scratch, package caches and oversized logs.
          Sessions, memories, skills, plugins, config and browser profiles are never touched. Applies at most once per 6 h.
        </p>

        {hygiene?.last?.total_before ? (
          <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[0.7rem] text-muted-foreground">
            <Pill
              tone={
                hygiene.last.tier === 'ok'
                  ? 'success'
                  : hygiene.last.tier === 'warn'
                    ? 'warn'
                    : 'destructive'
              }
            >
              {hygiene.last.tier}
            </Pill>
            <Pill tone="muted">
              {bytes(hygiene.last.total_before ?? 0)} → {bytes(hygiene.last.total_after ?? 0)}
            </Pill>
            <Pill tone={(hygiene.last.freed ?? 0) > 0 ? 'success' : 'muted'}>
              {hygiene.last.applied ? 'freed' : 'would free'} {bytes(hygiene.last.freed ?? 0)}
            </Pill>
            {hygiene.last.rate_limited && <Pill tone="warn">rate-limited</Pill>}
          </div>
        ) : null}

        {hygiene?.last?.categories?.map(category => (
          <ListRow
            action={
              <span className="font-mono text-xs">
                {category.deleted} file(s) · {bytes(category.freed)}
              </span>
            }
            description={`${bytes(category.before)} → ${bytes(category.after)} · ${category.rule}`}
            key={category.name}
            title={category.name}
          />
        ))}

        {hygiene && !hygiene.available && (
          <p className="text-xs text-destructive">Guard script missing: ~/.hermes/scripts/hermes_disk_guard.py</p>
        )}

        {hygiene?.next_apply_at ? (
          <p className="mt-1 text-[0.68rem] text-muted-foreground/70">Next automatic apply after {when(hygiene.next_apply_at)}.</p>
        ) : null}
      </div>
    </SettingsContent>
  )
}
