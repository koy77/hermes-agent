import { Codicon } from '@/components/ui/codicon'
import type { InterfaceMode } from '@/store/interface-mode'

import { ARTIFACTS_ROUTE, CAPABILITIES_ROUTE, CRON_ROUTE, MESSAGING_ROUTE } from '../../routes'
import type { SidebarNavId, SidebarNavItem } from '../../types'

/**
 * The workspace nav, ONE table with two surfaces (local customization): the
 * owner moved every row — `new-session` included — out of the sidebar rail and
 * into the right titlebar cluster, so the rail under SESSIONS|BOTS carries no
 * built-in row at all and the session list starts right under the tabs.
 *
 * `codicon` is the glyph name, not a component, so both surfaces render the same
 * glyph at their own size (the rail's 16px box, the titlebar's 14px cluster
 * size). Moving a row back into the rail is one edit to `TITLEBAR_NAV_IDS`.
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

/** Rows the titlebar renders instead of the sidebar rail — every built-in row. */
export const TITLEBAR_NAV_IDS: ReadonlySet<string> = new Set<string>([
  'new-session',
  'capabilities',
  'messaging',
  'artifacts',
  'cron'
])

/** Titlebar half — one tool per row, rendered left of the settings gear. */
export const TITLEBAR_NAV: readonly WorkspaceNavRow[] = WORKSPACE_NAV.filter(row =>
  TITLEBAR_NAV_IDS.has(row.id)
)

const toSidebarItem = (row: WorkspaceNavRow): SidebarNavItem => ({
  action: row.action,
  icon: props => <Codicon name={row.codicon} {...props} />,
  id: row.id,
  keybindActionId: row.keybindActionId,
  label: '',
  route: row.route,
  tier: row.tier
})

/**
 * The rail's new-session row as a nav item, for callers that must run its action
 * without a rail button (`selectSidebarItem` owns the behaviour). The titlebar
 * button and ⌘N therefore do what the rail row used to do.
 */
export const NEW_SESSION_ITEM: SidebarNavItem = toSidebarItem(WORKSPACE_NAV[0])
