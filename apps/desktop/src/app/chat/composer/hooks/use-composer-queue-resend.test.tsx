import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { $queuedPromptsBySession, getQueuedPrompts, resetFrozenQueuedTransportsForTests } from '@/store/composer-queue'
import { $notifications, clearNotifications } from '@/store/notifications'
import { reconcilePendingSubmissions } from '@/store/pending-submissions'
import { setSessionsLoading } from '@/store/session'

import type { QueueEditState } from '../composer-utils'
import { cancelQueuedPrompt, discardLostPrompt } from '../discard-lost-prompt'
import type { ChatBarProps } from '../types'

import { useComposerQueue } from './use-composer-queue'

vi.mock('@/store/gateway', async importOriginal => ({
  ...(await importOriginal<typeof import('@/store/gateway')>()),
  activeGateway: () => ({ request: () => Promise.resolve({ status: 'cancelled' }) })
}))

vi.mock('../discard-lost-prompt', () => ({
  cancelQueuedPrompt: vi.fn(async () => ({ status: 'cancelled' })),
  discardLostPrompt: vi.fn(async () => ({})),
  replaceQueuedPrompt: vi.fn()
}))

const SESSION_KEY = 'stored-session-resend'
const RUNTIME_ID = 'rt-session-resend'

function renderResendHook(busy = false) {
  const onSubmit = vi.fn<ChatBarProps['onSubmit']>(async () => true)
  const onCancel = vi.fn()
  const queueEditRef: { current: QueueEditState | null } = { current: null }
  const hook = renderHook(() =>
    useComposerQueue({
      activeQueueSessionKey: SESSION_KEY,
      attachments: [],
      busy,
      clearDraft: () => undefined,
      draftRef: { current: '' },
      focusInput: () => undefined,
      loadIntoComposer: () => undefined,
      onCancel,
      onSteer: undefined,
      onSubmit,
      queueEditRef,
      queueSessionKey: SESSION_KEY,
      sessionId: RUNTIME_ID
    })
  )

  return { hook, onCancel, onSubmit }
}

beforeEach(() => {
  window.localStorage.clear()
  $queuedPromptsBySession.set({})
  resetFrozenQueuedTransportsForTests()
  clearNotifications()
  // Keep the auto-drain effect out of these assertions: it does not run while discovery is loading.
  setSessionsLoading(true)
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
  $queuedPromptsBySession.set({})
  resetFrozenQueuedTransportsForTests()
  clearNotifications()
  setSessionsLoading(false)
})

describe('sendQueuedAsNew', () => {
  it('withdraws a server queued row and sends its text as a fresh message', async () => {
    reconcilePendingSubmissions(SESSION_KEY, [{ admission_id: 'adm-1', status: 'queued', user: 'send me now' }])
    const { hook, onSubmit } = renderResendHook()

    let sent: boolean | undefined
    await act(async () => {
      sent = await hook.result.current.sendQueuedAsNew('adm-1')
    })

    expect(sent).toBe(true)
    expect(cancelQueuedPrompt).toHaveBeenCalledWith(RUNTIME_ID, SESSION_KEY, 'adm-1', expect.any(Function))
    expect(onSubmit).toHaveBeenCalledWith(
      'send me now',
      expect.objectContaining({ fromQueue: true, sessionId: RUNTIME_ID, storedSessionId: SESSION_KEY })
    )
  })

  it('acknowledges a lost turn before sending, because it pauses every drain behind it', async () => {
    reconcilePendingSubmissions(SESSION_KEY, [
      { admission_id: 'lost', status: 'unknown', user: 'doomed turn' },
      { admission_id: 'adm-1', status: 'queued', user: 'send me now' }
    ])
    const { hook } = renderResendHook()

    await act(async () => {
      await hook.result.current.sendQueuedAsNew('adm-1')
    })

    expect(discardLostPrompt).toHaveBeenCalledWith(RUNTIME_ID, SESSION_KEY, 'lost', expect.any(Function))
    const discarded = vi.mocked(discardLostPrompt).mock.invocationCallOrder[0]!
    const withdrawn = vi.mocked(cancelQueuedPrompt).mock.invocationCallOrder[0]!
    expect(discarded).toBeLessThan(withdrawn)
  })

  it('leaves a row with attachments in its queue place', async () => {
    reconcilePendingSubmissions(SESSION_KEY, [
      { admission_id: 'adm-1', status: 'queued', user: 'see photo', media: true }
    ])
    const { hook, onSubmit } = renderResendHook()

    let sent: boolean | undefined
    await act(async () => {
      sent = await hook.result.current.sendQueuedAsNew('adm-1')
    })

    expect(sent).toBe(false)
    expect(cancelQueuedPrompt).not.toHaveBeenCalled()
    expect(onSubmit).not.toHaveBeenCalled()
    expect($notifications.get().length).toBeGreaterThan(0)
  })

  it('does nothing for the lost row itself', async () => {
    reconcilePendingSubmissions(SESSION_KEY, [{ admission_id: 'lost', status: 'unknown', user: 'doomed turn' }])
    const { hook, onSubmit } = renderResendHook()

    let sent: boolean | undefined
    await act(async () => {
      sent = await hook.result.current.sendQueuedAsNew('lost')
    })

    expect(sent).toBe(false)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('keeps the words in the queue when the send is refused', async () => {
    reconcilePendingSubmissions(SESSION_KEY, [{ admission_id: 'adm-1', status: 'queued', user: 'send me now' }])
    const { hook, onSubmit } = renderResendHook()
    onSubmit.mockResolvedValue(false)

    let sent: boolean | undefined
    await act(async () => {
      sent = await hook.result.current.sendQueuedAsNew('adm-1')
    })

    expect(sent).toBe(false)
    // The withdrawn server card retires on the owner's next snapshot; the words come back as a
    // local queued entry so the auto-drain can send them later.
    expect(getQueuedPrompts(SESSION_KEY).some(entry => !entry.serverStatus && entry.text === 'send me now')).toBe(true)
  })

  it('stops the running turn before the resend, so the new row is not held behind it', async () => {
    reconcilePendingSubmissions(SESSION_KEY, [{ admission_id: 'adm-1', status: 'queued', user: 'send me now' }])
    const { hook, onCancel, onSubmit } = renderResendHook(true)

    await act(async () => {
      await hook.result.current.sendQueuedAsNew('adm-1')
    })

    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onSubmit).toHaveBeenCalledWith('send me now', expect.objectContaining({ fromQueue: true }))
    // Withdraw the row, then stop (the gateway holds what a Stop finds queued), then submit — the
    // submit is what lifts that hold, so it must be the LAST of the three.
    const withdrawn = vi.mocked(cancelQueuedPrompt).mock.invocationCallOrder[0]!
    expect(withdrawn).toBeLessThan(onCancel.mock.invocationCallOrder[0]!)
    expect(onCancel.mock.invocationCallOrder[0]!).toBeLessThan(onSubmit.mock.invocationCallOrder[0]!)
  })

  it('survives a throwing send: the words come back into the queue instead of vanishing', async () => {
    reconcilePendingSubmissions(SESSION_KEY, [{ admission_id: 'adm-1', status: 'queued', user: 'send me now' }])
    const { hook, onSubmit } = renderResendHook()
    onSubmit.mockRejectedValue(new Error('gone'))

    let sent: boolean | undefined
    await act(async () => {
      sent = await hook.result.current.sendQueuedAsNew('adm-1')
    })

    expect(sent).toBe(false)
    expect(getQueuedPrompts(SESSION_KEY).some(entry => !entry.serverStatus && entry.text === 'send me now')).toBe(true)
    expect($notifications.get().length).toBeGreaterThan(0)
  })

  it('does not kill the turn for a row that still has another queued row ahead of it', async () => {
    reconcilePendingSubmissions(SESSION_KEY, [
      { admission_id: 'adm-1', status: 'queued', user: 'send me now' },
      { admission_id: 'adm-2', status: 'queued', user: 'after it' }
    ])
    const { hook, onCancel, onSubmit } = renderResendHook(true)

    await act(async () => {
      await hook.result.current.sendQueuedAsNew('adm-1')
    })

    // The FIFO keeps the order: withdrawing and resubmitting cannot jump the row ahead of `adm-2`,
    // so the interrupt would only run that one first — leave the running turn alone.
    expect(onCancel).not.toHaveBeenCalled()
    expect(onSubmit).toHaveBeenCalledWith('send me now', expect.objectContaining({ fromQueue: true }))
  })
})
