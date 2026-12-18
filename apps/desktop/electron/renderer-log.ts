/**
 * Renderer console/error capture shared by every renderer-content window.
 *
 * Historically only the primary window (`createWindow()`) attached a
 * `console-message` hook, so a renderer crash in ANY other window — secondary
 * session windows, instance windows, the HUD, quick entry, the pet overlay —
 * evaporated with the window: nothing in desktop.log, nothing to attach to a
 * bug report (#79428 defect B). The React error boundary logs crashes via
 * `console.error`, so windows without the hook also lost every boundary catch.
 *
 * `attachRendererConsoleCapture` is the one owner of that hook. Every window
 * that loads our renderer must go through it; the label says which window the
 * line came from so multi-window reports are diagnosable. Windows that load
 * EXTERNAL content (OAuth portals) must NOT attach — third-party pages can log
 * tokens or PII we never want on disk.
 */

type ConsoleMessageLevel = 'info' | 'warning' | 'error' | 'debug'

interface ConsoleMessageEventLike {
  level?: unknown
  message?: unknown
  sourceId?: unknown
  lineNumber?: unknown
}

interface ConsoleMessageDetails {
  level: ConsoleMessageLevel
  message: string
  sourceId: string
  lineNumber: number
}

interface WebContentsLike {
  on(event: 'console-message', listener: (event: ConsoleMessageEventLike) => void): unknown
}

interface WindowLike {
  webContents: WebContentsLike
}

let didReportConsoleMessageSignatureDrift = false

function isConsoleMessageDetails(value: unknown): value is ConsoleMessageDetails {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const event = value as ConsoleMessageEventLike

  const isKnownLevel =
    event.level === 'info' || event.level === 'warning' || event.level === 'error' || event.level === 'debug'

  return (
    isKnownLevel &&
    typeof event.message === 'string' &&
    typeof event.sourceId === 'string' &&
    typeof event.lineNumber === 'number'
  )
}

/** Format errors, Bot Chat wake warnings and renderer perf probes into one
 *  line, or null otherwise. Hermes's pinned Electron 40.x line puts severity
 *  and source metadata on the event object itself; accepting one listener
 *  argument also avoids Electron's deprecated positional
 *  `(event, level, message, line, sourceId)` path.
 *
 *  Errors are the default. Extra passthroughs: the `[bot-wake] ` warning the
 *  Bot Chat scheduler emits, the `[submit-...]` warnings the prompt-submit
 *  pipeline emits when it drops a send without a toast (they are the ONLY
 *  record that a message never reached the gateway — see submit.ts), and the
 *  `[perf]` prefix the renderer's latency probes emit at info level
 *  (app/chat/tab-open-perf.ts) — promoting those to `console.error` would put
 *  slow-but-healthy opens in crash triage, and dropping them keeps the
 *  numbers where nobody can read them. */
export function formatRendererConsoleLine(label: string, details: ConsoleMessageEventLike): string | null {
  if (!isConsoleMessageDetails(details)) {
    return null
  }

  // Retain the existing quiet console policy outside these support diagnostics.
  const isWakeWarning = details.level === 'warning' && details.message.startsWith('[bot-wake] ')
  // A submit that aborts (session drift, a rejected receipt, a lost lock) is
  // silent on purpose for the user; the warning is the only durable trace that
  // the prompt never reached the gateway, so it must land in desktop.log.
  const isSubmitDiagnostic = details.level === 'warning' && details.message.startsWith(SUBMIT_DIAGNOSTIC_WARNING_PREFIX)

  if (
    details.level !== 'error' &&
    !isWakeWarning &&
    !isSubmitDiagnostic &&
    !isPerfConsoleMessage(details.message)
  ) {
    return null
  }

  return `[renderer console:${label}] ${details.message} (${details.sourceId}:${String(details.lineNumber)})`
}

/** Prefix of every prompt-submit warning submit.ts emits when it drops a send:
 *  `[submit-drift-abort]` (context drift, lock held, receipt refused). */
export const SUBMIT_DIAGNOSTIC_WARNING_PREFIX = '[submit-drift-abort] '

/** Marker every renderer perf probe prefixes its console lines with. */
export const PERF_CONSOLE_PREFIX = '[perf]'

export function isPerfConsoleMessage(message: string): boolean {
  return message.startsWith(PERF_CONSOLE_PREFIX)
}

/** Attach the diagnostic console hook to a renderer window. `log` is the
 *  desktop.log sink (rememberLog in main.ts). */
export function attachRendererConsoleCapture(win: WindowLike, label: string, log: (line: string) => void): void {
  win.webContents.on('console-message', event => {
    if (!isConsoleMessageDetails(event)) {
      if (!didReportConsoleMessageSignatureDrift) {
        didReportConsoleMessageSignatureDrift = true
        log('[renderer console] Electron console-message signature drift detected; renderer errors may not be captured')
      }

      return
    }

    const formatted = formatRendererConsoleLine(label, event)

    if (formatted !== null) {
      log(formatted)
    }
  })
}

/** Format a renderer error-boundary report (hermes:logs:renderer-error IPC)
 *  for desktop.log. Boundary catches carry the component stack — the one piece
 *  of context a minified console line loses — so persist it alongside.
 *  Inputs are renderer-supplied: clamp so a hostile/buggy payload cannot bloat
 *  the log. */
export function formatRendererBoundaryReport(
  label: unknown,
  boundary: unknown,
  message: unknown,
  componentStack: unknown
): string {
  const clamp = (value: unknown, max: number): string => String(value ?? '').slice(0, max)

  const head = `[renderer crash:${clamp(label, 64) || 'unknown'}] [error-boundary:${clamp(boundary, 64) || 'unknown'}] ${
    clamp(message, 2000) || '(no message)'
  }`

  const stack = clamp(componentStack, 4000).trim()

  return stack ? `${head}\n${stack}` : head
}
