import { Codicon } from '@/components/ui/codicon'
import type { InterfaceMode } from '@/store/interface-mode'

import { ARTIFACTS_ROUTE, CAPABILITIES_ROUTE, CRON_ROUTE, MESSAGING_ROUTE } from '../../routes'
import type { SidebarNavId, SidebarNavItem } from '../../types'

/**
 * The workspace nav, ONE table with two surfaces (local customization): the
 * owner moved the four page rows out of the sidebar's icon rail and into the
 * right titlebar cluster — beside the settings gear — while `new-session` stays
 * under the SESSIONS|BOTS tabs, next to the list it creates into.
 *
 * `codicon` is the glyph name, not a component, so both surfaces render the same
 * glyph at their own size (the rail's 16px box, the titlebar's 14px cluster
 * size). Moving a row between the surfaces is one edit to `TITLEBAR_NAV_IDS`.
 */
export interface WorkspaceNavRow {
  id: SidebarNavId
  codicon: string
  /** Keybind action id — either surface's tooltip carries the label + hint. */
  keybindActionId: string
  /** Route-backed page; `new-session` carries an `action` instead. */
  route?: string
  action?: 'new-session'
  tier?: InterfaceMode
}

const WORKSPACE_NAV: readonly WorkspaceNavRow[] = [
  {
    id: 'new-session',
    codicon: 'robot',
    action: 'new-session',
    keybindActionId: 'session.new'
  },
  {
    id: 'capabilities',
    codicon: 'symbol-misc',
    route: CAPABILITIES_ROUTE,
    keybindActionId: 'nav.capabilities'
  },
  {
    id: 'messaging',
    codicon: 'comment',
    route: MESSAGING_ROUTE,
    keybindActionId: 'nav.messaging'
  },
  // Artifacts and Scheduled jobs are outputs of running Hermes the developer
  // way; Capabilities and Messaging are how anyone sets it up.
  {
    id: 'artifacts',
    codicon: 'files',
    route: ARTIFACTS_ROUTE,
    keybindActionId: 'nav.artifacts',
    tier: 'advanced'
  },
  {
    id: 'cron',
    codicon: 'watch',
    route: CRON_ROUTE,
    keybindActionId: 'nav.cron',
    tier: 'advanced'
  }
]

/** Rows that render in the titlebar instead of the sidebar rail. */
export const TITLEBAR_NAV_IDS: ReadonlySet<string> = new Set<string>([
  'capabilities',
  'messaging',
  'artifacts',
  'cron'
])

/** Titlebar half — one tool per row, rendered left of the settings gear. */
export const TITLEBAR_NAV: readonly WorkspaceNavRow[] = WORKSPACE_NAV.filter(row =>
  TITLEBAR_NAV_IDS.has(row.id)
)

/** Sidebar half — the rows that are still rail rows. */
export const SIDEBAR_NAV: SidebarNavItem[] = WORKSPACE_NAV.filter(row => !TITLEBAR_NAV_IDS.has(row.id)).map(
  row => ({
    ...row,
    icon: props => <Codicon name={row.codicon} {...props} />,
    label: ''
  })
)
