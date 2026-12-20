import type { SessionInfo } from '@/types/hermes'
import { sessionOpenedKey } from '@/store/session-last-opened'

/**
 * Topic buckets for the empty-chat session list.
 *
 * The list is built from the titles the session already carries — no network,
 * no model, no stored state. A title scores every rule by the keyword stems it
 * contains; the highest score wins and a tie keeps the earlier (more specific)
 * rule. That keeps the classifier pure and testable, and leaves the whole
 * vocabulary in one editable table.
 */
export type TopicKey = 'clients' | 'hermes' | 'jobs' | 'mail' | 'money' | 'other' | 'research' | 'trading'

export interface TopicRule {
  key: TopicKey
  label: string
  keywords: string[]
}

/** Order is tie-break priority: specific themes before broad ones. */
export const TOPIC_RULES: readonly TopicRule[] = [
  {
    key: 'trading',
    label: 'Трейдинг XAUUSD',
    keywords: [
      'xau',
      'gold',
      'jforex',
      'mt4',
      'mt5',
      'тик',
      'свеч',
      'macd',
      'ema',
      'советник',
      'стратег',
      't line',
      'tline',
      'пробой',
      'свинг',
      'спред',
      'pocket',
      'брокер',
      'график',
      'сигнал'
    ]
  },
  {
    key: 'hermes',
    label: 'Hermes: промпты и плагины',
    keywords: [
      'hermes',
      'промпт',
      'prompt',
      'плагин',
      'plugin',
      'скилл',
      'skill',
      'harness',
      'mnemosyne',
      'gateway',
      'desktop',
      'панель',
      'токен',
      'llm',
      'модел',
      'сесси',
      'сеанс',
      'context',
      'eval'
    ]
  },
  {
    key: 'clients',
    label: 'Клиентские проекты',
    keywords: [
      'dentelo',
      'dentello',
      'desp',
      'atlas',
      'laravel',
      'symfony',
      'php',
      'vue',
      'react',
      'deploy',
      'docker',
      'api',
      'octane',
      'frankenphp',
      'marketplace',
      'микросервис'
    ]
  },
  {
    key: 'jobs',
    label: 'Работа и вакансии',
    keywords: [
      'ваканс',
      'djinni',
      'dou',
      'интервью',
      'cv',
      'резюме',
      'отклик',
      'job',
      'freelance',
      'рекрут',
      'зарплат',
      'senior',
      'contract',
      'контракт'
    ]
  },
  {
    key: 'mail',
    label: 'Почта и рассылки',
    keywords: ['gmail', 'smtp', 'почт', 'email', 'рассылк', 'proton', 'ящик', 'домен', 'dns', 'spf', 'dkim', 'mail', 'inbox']
  },
  {
    key: 'research',
    label: 'Research и контент',
    keywords: [
      'видео',
      'youtube',
      'транскрипт',
      'research',
      'статья',
      'reddit',
      'инстаграм',
      'контент',
      'кейс',
      'курс',
      'обзор',
      'новост',
      'telnet',
      'rfc'
    ]
  },
  {
    key: 'money',
    label: 'Деньги и бизнес',
    keywords: [
      'оплат',
      'платеж',
      'платёж',
      'stripe',
      'gusto',
      'flippa',
      'бизнес',
      'saas',
      'цен',
      'инвойс',
      'счет',
      'счёт',
      'agent collect',
      'продать'
    ]
  }
]

const OTHER_LABEL = 'Разное'

/** Rule order decides a tie, so a title matching two themes lands in the
 *  narrower one. */
export function classifyTopic(title: string): TopicKey {
  const haystack = normalize(title)

  let bestKey: TopicKey = 'other'
  let bestScore = 0

  for (const rule of TOPIC_RULES) {
    let score = 0

    for (const keyword of rule.keywords) {
      if (matches(haystack, keyword)) {
        // Short stems ("cv", "mt5", "xau") are still highly specific; long ones
        // carry more signal, so weight by length rather than counting matches.
        score += keyword.length <= 4 ? 2 : 3
      }
    }

    if (score > bestScore) {
      bestScore = score
      bestKey = rule.key
    }
  }

  return bestKey
}

export function topicLabel(key: TopicKey): string {
  return TOPIC_RULES.find(rule => rule.key === key)?.label ?? OTHER_LABEL
}

/** A session's recency stamp (last activity, falling back to creation), in
 *  Unix SECONDS — `relativeTime` expects milliseconds. */
export function sessionRecency(session: SessionInfo): number {
  return session.last_active || session.started_at || 0
}

export interface TopicGroup {
  key: TopicKey
  label: string
  sessions: SessionInfo[]
  /** Recency of the group's newest session, in Unix seconds. */
  latest: number
}

/** Pool cap: the empty chat never needs the whole history, and a bounded pool
 *  keeps classification and rendering constant. */
export const TOPIC_POOL_LIMIT = 60

/** How many API-server requests the API accordion on the empty chat lists. */
export const API_SESSIONS_LIMIT = 50

/** How many recent chats the empty chat's header shows: 10 = two rows of five. */
export const RECENT_CELLS_LIMIT = 10

export function buildTopicGroups(sessions: SessionInfo[], pool = TOPIC_POOL_LIMIT): TopicGroup[] {
  const recent = sessions
    .filter(isListableSession)
    .slice()
    .sort((a, b) => sessionRecency(b) - sessionRecency(a))
    .slice(0, pool)

  const byKey = new Map<TopicKey, SessionInfo[]>()

  for (const session of recent) {
    const key = classifyTopic(sessionTitleOf(session))
    const bucket = byKey.get(key)

    if (bucket) {
      bucket.push(session)
    } else {
      byKey.set(key, [session])
    }
  }

  return [...byKey.entries()]
    .map(([key, bucket]) => ({
      key,
      label: topicLabel(key),
      sessions: bucket,
      latest: sessionRecency(bucket[0])
    }))
    .sort((a, b) => b.latest - a.latest)
}

/** Rows the empty chat may list: visible, real conversations with a title. */
export function isListableSession(session: SessionInfo): boolean {
  if (session.archived || session.hidden || session.is_internal_child) {
    return false
  }

  if (session.message_count <= 0) {
    return false
  }

  return Boolean(sessionTitleOf(session))
}

/** The newest listable sessions — the empty chat's header cells (10 = two
 *  rows of five). Ordered by when the user last OPENED the conversation
 *  (`lastOpenedAt`, keyed by the durable lineage id, epoch ms); a session with
 *  no recorded open falls back to its last activity, scaled to ms so both
 *  compare on one axis. */
export function recentSessions(
  sessions: SessionInfo[],
  limit = RECENT_CELLS_LIMIT,
  lastOpenedAt: Record<string, number> = {}
): SessionInfo[] {
  const rank = (session: SessionInfo): number => {
    const opened = lastOpenedAt[sessionOpenedKey(session)]

    if (typeof opened === 'number' && Number.isFinite(opened) && opened > 0) {
      return opened
    }

    return sessionRecency(session) * 1000
  }

  return sessions
    .filter(isListableSession)
    .slice()
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, limit)
}

/**
 * How long the session has been working, in seconds: its start → its last
 * activity, and while it is live (`is_active`, the backend's 300 s activity
 * window) → now, so its counter keeps running.
 */
export function sessionWorkSeconds(session: SessionInfo, nowMs: number): number {
  const start = session.started_at || session.last_active || 0
  const end = session.is_active
    ? Math.max(session.last_active || 0, Math.floor(nowMs / 1000))
    : session.last_active || start

  return Math.max(0, end - start)
}

/** Active-minute readout: "42м", "2ч 05м", "<1м" for a just-started chat. */
export function formatWorkDuration(seconds: number): string {
  const minutes = Math.floor(Math.max(0, seconds) / 60)

  if (minutes < 1) {
    return '<1м'
  }

  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60

  return hours ? `${hours}ч ${String(rest).padStart(2, '0')}м` : `${rest}м`
}

export function sessionTitleOf(session: SessionInfo): string {
  return (session.title || session.preview || '').trim()
}

/** Short model name for a session cell: provider prefixes stripped, '' when
 *  the row carries no model. */
export function sessionModelLabel(session: SessionInfo): string {
  const raw = (session.model ?? '').trim()

  if (!raw) {
    return ''
  }

  const slash = raw.lastIndexOf('/')

  return slash >= 0 ? raw.slice(slash + 1) : raw
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/ё/g, 'е')
}

/**
 * Latin keywords match whole words only — otherwise "api" fires inside
 * "capital" and "dou" inside "double". Cyrillic keywords match by stem
 * ("почт" → "почты"), because Russian titles inflect and stems are the point.
 */
function matches(haystack: string, keyword: string): boolean {
  const latin = /^[a-z0-9 .]+$/.test(keyword)
  let from = 0

  for (;;) {
    const at = haystack.indexOf(keyword, from)

    if (at < 0) {
      return false
    }

    if (!latin) {
      return true
    }

    const before = at === 0 ? '' : haystack[at - 1]
    const after = haystack[at + keyword.length] ?? ''

    if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) {
      return true
    }

    from = at + 1
  }
}
