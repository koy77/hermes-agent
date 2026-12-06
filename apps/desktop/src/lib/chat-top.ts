/**
 * CHAT TOP — a full-width bar at the top of the chat page, above the
 * transcript and above the intro splash.
 *
 * The titlebar slots are window chrome (they sit over the sidebar and the
 * window controls); this one belongs to the page itself: a plugin rendering
 * server/account telemetry puts it where the eye already is when a new chat
 * opens. Contributions render in order, each with its own layout; an empty
 * area collapses to nothing.
 */
export const CHAT_TOP_AREA = 'chat.top'
