import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { atom } from 'nanostores'
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { type SessionView, SessionViewProvider } from '@/app/chat/session-view'
import { normalizeOrLocalPreviewTarget } from '@/lib/local-preview'
import { openPreview } from '@/store/preview'

vi.mock('@assistant-ui/react', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAuiState: (select: (state: unknown) => unknown) =>
    select({ message: { id: 'msg-1', status: { type: 'complete' } }, thread: { isRunning: false } })
}))

vi.mock('@/lib/local-preview', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  normalizeOrLocalPreviewTarget: vi.fn()
}))

vi.mock('@/store/preview', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  openPreview: vi.fn()
}))

const { ToolFallback } = await import('./fallback')

const resolvedPath = '/home/ttt/.config/opencode/opencode.jsonc'

const fileEdit = {
  args: { path: 'opencode.jsonc' },
  result: {
    inline_diff: '--- a/opencode.jsonc\n+++ b/opencode.jsonc\n@@\n-"a": 1\n+"a": 2\n',
    resolved_path: resolvedPath,
    success: true
  },
  toolCallId: 'call-1',
  toolName: 'patch'
} as unknown as ComponentProps<typeof ToolFallback>

/** Minimal primary view: pause-free transcript, cwd used for relative paths. */
function primaryView(): SessionView {
  return {
    ...({} as SessionView),
    $cwd: atom('/home/ttt'),
    $messages: atom([{ id: 'msg-1', parts: [], role: 'assistant' }]),
    $runtimeId: atom<null | string>('runtime-1'),
    $storedId: atom<null | string>('runtime-1'),
    kind: 'primary'
  }
}

afterEach(() => {
  cleanup()
  vi.mocked(normalizeOrLocalPreviewTarget).mockReset()
  vi.mocked(openPreview).mockClear()
})

describe('file-edit tool row: open the file in the preview pane', () => {
  // The card shows only the hunks. The header carries its own control for the
  // file's current contents, so the answer to "what does it say now" is one
  // click away instead of a trip to the file tree.
  it('opens the tool-reported absolute path in the preview pane', async () => {
    vi.mocked(normalizeOrLocalPreviewTarget).mockResolvedValue({
      kind: 'file',
      label: 'opencode.jsonc',
      path: resolvedPath,
      previewKind: 'text',
      source: resolvedPath,
      url: `file://${resolvedPath}`
    })

    const { container, getByLabelText } = render(
      <SessionViewProvider value={primaryView()}>
        <ToolFallback {...fileEdit} />
      </SessionViewProvider>
    )

    const toggle = container.querySelector('button[aria-expanded]')
    const expandedBefore = toggle?.getAttribute('aria-expanded')

    fireEvent.click(getByLabelText('Open preview'))

    await waitFor(() => expect(openPreview).toHaveBeenCalledTimes(1))
    expect(vi.mocked(normalizeOrLocalPreviewTarget).mock.calls[0]?.[0]).toBe(resolvedPath)
    expect(vi.mocked(openPreview).mock.calls[0]?.[0]?.path).toBe(resolvedPath)
    // The preview control lives inside the disclosure row's toggle button, so
    // its click must not also collapse the card.
    expect(toggle?.getAttribute('aria-expanded')).toBe(expandedBefore)
  })

  it('keeps the row unexpandable-free for non-file tools: no preview control', () => {
    const { queryByLabelText } = render(
      <SessionViewProvider value={primaryView()}>
        <ToolFallback {...({ ...fileEdit, toolName: 'read_file' } as unknown as ComponentProps<typeof ToolFallback>)} />
      </SessionViewProvider>
    )

    expect(queryByLabelText('Open preview')).toBeNull()
  })
})
