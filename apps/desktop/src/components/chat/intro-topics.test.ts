import { describe, expect, it } from 'vitest'

import type { SessionInfo } from '@/types/hermes'

import { buildTopicGroups, classifyTopic, formatWorkDuration, recentSessions, sessionModelLabel, sessionWorkSeconds } from './intro-topics'

function session(partial: Partial<SessionInfo> & { id: string }): SessionInfo {
  return {
    archived: false,
    hidden: false,
    is_internal_child: false,
    message_count: 4,
    preview: null,
    started_at: 1_000,
    title: null,
    ...partial
  } as unknown as SessionInfo
}

describe('classifyTopic', () => {
  it.each([
    ['Соединить наклонные линии сигнала на тике 89', 'trading'],
    ['Интеграция сигналов JForex в MT5', 'trading'],
    ['Найти советник T line для MT4', 'trading'],
    ['Develop hermes self-dev skill', 'hermes'],
    ['Как работают Docker Mesa и плагины LLM harness', 'hermes'],
    ['Оценка DeepSeek Harness на evals с плагинами', 'hermes'],
    ['Self dev skill', 'hermes'],
    ['Просмотр логов сессии LLM', 'hermes'],
    ['Как формируется prompt и работает LLM', 'hermes'],
    ['Build Ukrposhta-style marketplace on Laravel Octane', 'clients'],
    ['Подготовка к интервью Senior Full Stack', 'jobs'],
    ['Аудит вакансий Djinni, выгрузка 8 страниц в CSV', 'jobs'],
    ['Написать Крису про messages plus и контракт', 'jobs'],
    ['Проблема регистрации почты Proton в Украине', 'mail'],
    ['Регистрация Gmail на 30 ящиков через телефоны', 'mail'],
    ['Регистрация email без телефона для рассылок', 'mail'],
    ['Найти YouTube-кейс с рукописными конвертами', 'research'],
    ['Что такое база RFC и telnet', 'research'],
    ['Обзор нововведений PHP 8.5', 'research'],
    ['Скачать транскрипты 100 видео Starter Story', 'research'],
    ['Приём оплат через Gusto из Сан-Франциско', 'money'],
    ['Проанализировать бизнес-модель лота на Flippa', 'money'],
    ['Собрать агента по agent collect и продать', 'money'],
    ['Позвонить маме', 'other']
  ])('%s → %s', (title, expected) => {
    expect(classifyTopic(title)).toBe(expected)
  })

  it('matches latin keywords as whole words, not inside longer words', () => {
    expect(classifyTopic('Capital allocation notes')).toBe('other')
    expect(classifyTopic('Double entry bookkeeping')).toBe('other')
  })

  it('matches cyrillic stems inside inflected words', () => {
    expect(classifyTopic('Настройка почтового домена')).toBe('mail')
  })

  it('ignores case and ё/е spelling', () => {
    expect(classifyTopic('ПЛАТЁЖНЫЙ провайдер')).toBe('money')
    expect(classifyTopic('платежный провайдер')).toBe('money')
  })
})

describe('buildTopicGroups', () => {
  it('groups the current real session titles the way the resolution promised', () => {
    const titles = [
      'Develop hermes self-dev skill',
      'Build Ukrposhta-style marketplace on Laravel Octane',
      'Найти YouTube-кейс с рукописными конвертами',
      'Проблема регистрации почты Proton в Украине',
      'Что такое база RFC и telnet',
      'Как работают Docker Mesa и плагины LLM harness',
      'Оценка DeepSeek Harness на evals с плагинами',
      'Соединить наклонные линии сигнала на тике 89',
      'Self dev skill',
      'Обзор нововведений PHP 8.5',
      'Интеграция сигналов JForex в MT5',
      'Просмотр логов сессии LLM',
      'Регистрация Gmail на 30 ящиков через телефоны',
      'Приём оплат через Gusto из Сан-Франциско',
      'Найти советник T line для MT4',
      'Как формируется prompt и работает LLM',
      'Регистрация email без телефона для рассылок',
      'Research по теме',
      'Подготовка к интервью Senior Full Stack',
      'Проанализировать бизнес-модель лота на Flippa',
      'Скачать транскрипты 100 видео Starter Story',
      'Собрать агента по agent collect и продать',
      'Аудит вакансий Djinni, выгрузка 8 страниц в CSV',
      'Написать Крису про messages plus и контракт'
    ]

    const sessions = titles.map((title, index) =>
      session({ id: `s${index}`, last_active: 1_700_000_000 - index * 60, title })
    )

    const groups = buildTopicGroups(sessions)
    const counts = Object.fromEntries(groups.map(group => [group.key, group.sessions.length]))

    expect(counts).toEqual({
      hermes: 6,
      clients: 1,
      research: 5,
      mail: 3,
      trading: 3,
      money: 3,
      jobs: 3
    })
    expect(groups.reduce((total, group) => total + group.sessions.length, 0)).toBe(titles.length)
  })

  it('sorts groups and their sessions by recency, newest first', () => {
    const groups = buildTopicGroups([
      session({ id: 'old-mail', title: 'Почта: старый ящик', last_active: 100 }),
      session({ id: 'new-trade', title: 'XAU тик 89', last_active: 900 }),
      session({ id: 'mid-trade', title: 'JForex MT5', last_active: 500 }),
      session({ id: 'newer-mail', title: 'Gmail рассылка', last_active: 700 })
    ])

    expect(groups.map(group => group.key)).toEqual(['trading', 'mail'])
    expect(groups[0].sessions.map(item => item.id)).toEqual(['new-trade', 'mid-trade'])
    expect(groups[1].sessions.map(item => item.id)).toEqual(['newer-mail', 'old-mail'])
    expect(groups[0].latest).toBe(900)
  })

  it('drops archived, hidden, internal and empty sessions', () => {
    const groups = buildTopicGroups([
      session({ id: 'ok', title: 'XAU тик', last_active: 10 }),
      session({ archived: true, id: 'archived', title: 'XAU архив', last_active: 20 }),
      session({ hidden: true, id: 'hidden', title: 'XAU скрытый', last_active: 30 }),
      session({ id: 'child', is_internal_child: true, title: 'XAU делегат', last_active: 40 }),
      session({ id: 'empty', message_count: 0, title: 'XAU пустой', last_active: 50 }),
      session({ id: 'untitled', last_active: 60, title: null })
    ])

    const ids = groups.flatMap(group => group.sessions.map(item => item.id))

    expect(ids).toEqual(['ok'])
  })

  it('falls back to the preview when a session has no title', () => {
    const groups = buildTopicGroups([session({ id: 'preview', preview: 'Gmail: тест рассылки', title: null })])

    expect(groups[0].key).toBe('mail')
    expect(groups[0].sessions).toHaveLength(1)
  })

  it('returns nothing for an empty list', () => {
    expect(buildTopicGroups([])).toEqual([])
  })

  it('caps the pool so classification stays bounded', () => {
    const sessions = Array.from({ length: 10 }, (_, index) =>
      session({ id: `s${index}`, last_active: 1_000 - index, title: `XAU тик ${index}` })
    )

    expect(buildTopicGroups(sessions, 4)[0].sessions).toHaveLength(4)
  })

  it('does not reorder the caller-owned array', () => {
    const first = session({ id: 'a', last_active: 1, title: 'XAU' })
    const second = session({ id: 'b', last_active: 2, title: 'Gmail' })
    const input = [first, second]

    buildTopicGroups(input)

    expect(input.map(item => item.id)).toEqual(['a', 'b'])
  })
})

describe('recentSessions', () => {
  it('returns the newest listable chats first, capped at the limit', () => {
    const rows = [
      session({ id: 'old', last_active: 100, title: 'Old chat' }),
      session({ id: 'new', last_active: 300, title: 'New chat' }),
      session({ id: 'mid', last_active: 200, title: 'Mid chat' }),
      session({ id: 'archived', archived: true, last_active: 400, title: 'Archived' }),
      session({ id: 'untitled', last_active: 500, title: null, preview: null })
    ]

    expect(recentSessions(rows, 2).map(item => item.id)).toEqual(['new', 'mid'])
  })
})

describe('sessionWorkSeconds / formatWorkDuration', () => {
  it('measures a finished session from start to last activity', () => {
    expect(sessionWorkSeconds(session({ id: 'a', started_at: 1_000, last_active: 1_600 }), 9_999_999)).toBe(600)
  })

  it('keeps counting a live session up to now', () => {
    const live = session({ id: 'live', is_active: true, last_active: 1_600, started_at: 1_000 })

    expect(sessionWorkSeconds(live, 2_000_000)).toBe(1_000)
    // `now` behind the last activity never shrinks the counter.
    expect(sessionWorkSeconds(live, 500_000)).toBe(600)
  })

  it('formats minutes and hours, under a minute reads <1м', () => {
    expect(formatWorkDuration(0)).toBe('<1м')
    expect(formatWorkDuration(59)).toBe('<1м')
    expect(formatWorkDuration(600)).toBe('10м')
    expect(formatWorkDuration(61 * 60)).toBe('1ч 01м')
  })
})

describe('recentSessions — last opened ordering', () => {
  it('keeps two rows of five: ten cells by default', () => {
    const rows = Array.from({ length: 12 }, (_, index) =>
      session({ id: `s${index}`, last_active: 1_700_000_000 + index, title: `Chat ${index}` })
    )

    expect(recentSessions(rows)).toHaveLength(10)
    expect(recentSessions(rows).map(item => item.id)[0]).toBe('s11')
  })

  it('orders by the recorded last open before last activity', () => {
    const rows = [
      session({ id: 'busy', last_active: 1_700_000_900, title: 'Busy chat' }),
      session({ id: 'opened-late', last_active: 1_700_000_100, title: 'Opened late' }),
      session({ id: 'opened-mid', last_active: 1_700_000_500, title: 'Opened mid' })
    ]

    const opened = {
      busy: 1_700_000_100_000,
      'opened-late': 1_700_000_800_000,
      'opened-mid': 1_700_000_500_000
    }

    expect(recentSessions(rows, 10, opened).map(item => item.id)).toEqual(['opened-late', 'opened-mid', 'busy'])
  })

  it('keys the recorded open by the lineage root of a compression tip', () => {
    const rows = [
      session({ id: 'tip', _lineage_root_id: 'root', last_active: 1_700_000_100, title: 'Tip chat' }),
      session({ id: 'other', last_active: 1_700_000_200, title: 'Other chat' })
    ]

    const opened = { root: 1_700_000_800_000, other: 1_700_000_500_000 }

    expect(recentSessions(rows, 10, opened).map(item => item.id)).toEqual(['tip', 'other'])
  })

  it('falls back to recency for a session with no recorded open', () => {
    const rows = [
      session({ id: 'never', last_active: 1_700_000_900, title: 'Never opened' }),
      session({ id: 'opened', last_active: 1_700_000_100, title: 'Opened' })
    ]

    expect(recentSessions(rows, 10, { opened: 1_700_000_500_000 }).map(item => item.id)).toEqual(['never', 'opened'])
  })
})

describe('sessionModelLabel', () => {
  it('strips a provider prefix and keeps the model name', () => {
    expect(sessionModelLabel(session({ id: 'a', model: 'opencode-go/deepseek-v4.1-flash' }))).toBe('deepseek-v4.1-flash')
    expect(sessionModelLabel(session({ id: 'b', model: 'claude-opus-5-5' }))).toBe('claude-opus-5-5')
  })

  it('reads empty when the session has no model', () => {
    expect(sessionModelLabel(session({ id: 'c', model: null }))).toBe('')
    expect(sessionModelLabel(session({ id: 'd' }))).toBe('')
  })
})
