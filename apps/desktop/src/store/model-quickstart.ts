import { atom } from 'nanostores'

import { persistString, storedString } from '@/lib/storage'

/**
 * Quick-start model buttons shown on the empty chat (bottom corner) and edited
 * on Settings ▸ Modifications. Each entry is just provider + model (+ the
 * effort/fast preset applied together with the pick) — desktop-local, like
 * the other composer preferences, so no backend or plugin route is needed to
 * add one.
 */
export interface QuickModel {
  /** Stable id: React key + the handle edits address. */
  id: string
  label: string
  provider: string
  model: string
  /** Reasoning effort preset: '' inherits the profile default, 'none' turns
   *  thinking off, otherwise a REASONING_EFFORTS level. */
  effort: string
  /** Fast (priority) speed preset applied with the pick. */
  fast: boolean
}

const STORAGE_KEY = 'hermes.desktop.quickModels'

export const DEFAULT_QUICK_MODELS: readonly QuickModel[] = [
  { effort: '', fast: false, id: 'deepseek', label: 'DeepSeek 4.1', model: 'deepseek-v4.1-flash', provider: 'opencode-go' },
  { effort: '', fast: false, id: 'opus', label: 'Opus 5.5', model: 'claude-opus-5-5', provider: 'anthropic' },
  { effort: '', fast: false, id: 'highq', label: 'HighQ', model: 'claude-haiku-5-5', provider: 'anthropic' }
]

function sanitize(value: unknown): QuickModel[] | null {
  if (!Array.isArray(value)) {
    return null
  }

  const out: QuickModel[] = []

  for (const raw of value) {
    if (!raw || typeof raw !== 'object') {
      continue
    }

    const record = raw as Record<string, unknown>

    if (typeof record.provider !== 'string' || typeof record.model !== 'string') {
      continue
    }

    const provider = record.provider.trim()
    const model = record.model.trim()

    if (!provider || !model) {
      continue
    }

    const id = typeof record.id === 'string' && record.id.trim() ? record.id.trim() : `qm-${out.length}`

    out.push({
      effort: typeof record.effort === 'string' ? record.effort : '',
      fast: record.fast === true,
      id,
      label: typeof record.label === 'string' && record.label.trim() ? record.label.trim() : model,
      model,
      provider
    })
  }

  return out
}

function load(): QuickModel[] {
  const raw = storedString(STORAGE_KEY)

  if (!raw) {
    return DEFAULT_QUICK_MODELS.map(entry => ({ ...entry }))
  }

  try {
    return sanitize(JSON.parse(raw)) ?? DEFAULT_QUICK_MODELS.map(entry => ({ ...entry }))
  } catch {
    return DEFAULT_QUICK_MODELS.map(entry => ({ ...entry }))
  }
}

export const $quickModels = atom<QuickModel[]>(load())

function save(next: QuickModel[]) {
  $quickModels.set(next)
  persistString(STORAGE_KEY, JSON.stringify(next))
}

/** Append an empty draft row (provider/model blank → not shown on the chat)
 *  and return its id so the caller can focus its provider input. */
export function addQuickModel(): string {
  const id = `qm-${Date.now().toString(36)}`
  const existing = $quickModels.get()
  let candidate = id

  for (let i = 1; existing.some(entry => entry.id === candidate); i += 1) {
    candidate = `${id}-${i}`
  }

  save([...existing, { effort: '', fast: false, id: candidate, label: '', model: '', provider: '' }])

  return candidate
}

export function updateQuickModel(id: string, patch: Partial<Omit<QuickModel, 'id'>>) {
  save($quickModels.get().map(entry => (entry.id === id ? { ...entry, ...patch } : entry)))
}

export function removeQuickModel(id: string) {
  save($quickModels.get().filter(entry => entry.id !== id))
}

/** Entries the empty chat can actually launch: provider and model filled. */
export function usableQuickModels(entries: readonly QuickModel[]): QuickModel[] {
  return entries.filter(entry => Boolean(entry.provider.trim() && entry.model.trim()))
}

export function resetQuickModels() {
  save(DEFAULT_QUICK_MODELS.map(entry => ({ ...entry })))
}
