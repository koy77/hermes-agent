import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as Hermes from '@/hermes'

import { OpsSettings } from './ops-settings'

const state = {
  generated_at: 1_766_000_000,
  home: '/home/ttt/.hermes',
  modifications: {
    checkout: '/home/ttt/.hermes/hermes-agent',
    branch: 'local',
    head: 'cafb1706cdd48b570c365e8d083369ea96a5bc42',
    build_sha: 'cafb1706cdd4',
    version: '0.23.1',
    dirty: false,
    ahead: 2,
    behind: 0,
    count: 2,
    commits: [
      {
        added: 43,
        files: 2,
        live: true,
        removed: 2,
        sha: 'cafb1706cdd48b570c365e8d083369ea96a5bc42',
        short: 'cafb1706cd',
        subject: 'fix(desktop): scope empty-chat topic groups to the active profile',
        ts: 1_765_000_000
      },
      {
        added: 651,
        files: 5,
        live: false,
        removed: 5,
        sha: '87c8746ecaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        short: '87c8746eca',
        subject: 'feat(desktop): topic-grouped recent sessions on the empty chat',
        ts: 1_764_000_000
      }
    ]
  },
  outside: { plugins: ['mnemosyne', 'session-digest'], skills: 246, hooks: ['protected-md-guard.py'], profiles: ['default', 'gold'] },
  runtime: {
    state: 'running',
    pid: 2867494,
    uptime_seconds: 509_869,
    version: '0.23.1',
    code_sha: 'cafb1706cdd4',
    active_agents: 5,
    profiles: ['default', 'gold'],
    session_store: 'ok',
    api_server: 'connected',
    api_listener: 'http://172.17.0.1:8642',
    log: '/home/ttt/.hermes/logs/gateway.log'
  },
  updates: {
    local_ahead: 2,
    local_behind: 0,
    main_ahead: 72_781,
    main_behind: 1,
    upstream_checked_at: 1_794_695_909
  },
  storage: {
    status: 'ready' as const,
    stale: false,
    total: 27_881_090_362,
    dirs: [
      { bytes: 6_683_000_000, name: 'sessions' },
      { bytes: 6_009_000_000, name: 'profiles' }
    ]
  }
}

const hygiene = {
  available: true,
  running: false,
  script: '/home/ttt/.hermes/scripts/hermes_disk_guard.py',
  last: {
    ts: 1_766_000_000,
    tier: 'high',
    applied: true,
    rate_limited: false,
    total_before: 25_790_000_000,
    total_after: 16_550_000_000,
    freed: 9_244_000_000,
    categories: [
      {
        name: 'request dumps',
        before: 9_400_000_000,
        after: 800_000_000,
        deleted: 10_712,
        freed: 8_600_000_000,
        rule: 'keep ≤6h and ≤150.0 MB, min age 30m'
      }
    ]
  },
  history: [],
  next_apply_at: 1_766_010_000
}

const hermesApi = vi.fn()

vi.mock('@/hermes', async (importOriginal): Promise<Record<string, unknown>> => {
  const actual = await importOriginal<typeof Hermes>()

  return { ...actual, hermesApi: (...args: unknown[]) => hermesApi(...args) }
})

afterEach(() => {
  cleanup()
  hermesApi.mockReset()
})

describe('OpsSettings', () => {
  it('renders local patches, live state and storage from one state read', async () => {
    hermesApi.mockImplementation(async (request: { path: string }) =>
      request.path.includes('/hygiene') ? hygiene : state
    )
    render(<OpsSettings />)

    expect(await screen.findByText(/scope empty-chat topic groups/)).toBeTruthy()
    expect(screen.getByText(/topic-grouped recent sessions/)).toBeTruthy()
    // One commit is an ancestor of the build sha, the other is not.
    expect(screen.getByText('live')).toBeTruthy()
    expect(screen.getByText('needs rebuild')).toBeTruthy()
    expect(screen.getByText('sessions')).toBeTruthy()
    expect(screen.getByText('6.2 GB')).toBeTruthy()
    expect(screen.getByText('Hygiene')).toBeTruthy()
    expect(screen.getByText('request dumps')).toBeTruthy()
    expect(screen.getByText(/would free|freed/)).toBeTruthy()
    expect(hermesApi).toHaveBeenCalledWith({ path: '/api/plugins/ops/state' })
  })

  it('offers the enable command when the plugin backend is off', async () => {
    hermesApi.mockRejectedValue(new Error('404 plugin ops is not enabled'))
    render(<OpsSettings />)

    expect(await screen.findByText('Ops backend is off')).toBeTruthy()
    expect(screen.getByText(/hermes plugins enable ops/)).toBeTruthy()
  })

  it('loads a diff on demand and collapses it again', async () => {
    hermesApi.mockImplementation(async (request: { path: string }) =>
      request.path.startsWith('/api/plugins/ops/modification/')
        ? { diff: 'diff --git a/x b/x\n+one line', truncated: false }
        : request.path.includes('/hygiene')
          ? hygiene
          : state
    )
    render(<OpsSettings />)

    fireEvent.click((await screen.findAllByText('Diff'))[0])

    expect(await screen.findByText(/\+one line/)).toBeTruthy()

    fireEvent.click(screen.getByText('Hide'))

    await waitFor(() => expect(screen.queryByText(/\+one line/)).toBeNull())
  })
})
