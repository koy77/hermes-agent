import { useStore } from '@nanostores/react'

import { cn } from '@/lib/utils'
import { $quickModels, usableQuickModels, type QuickModel } from '@/store/model-quickstart'
import {
  $currentModel,
  $currentProvider,
  markComposerSelectionManual,
  setCurrentFastMode,
  setCurrentModel,
  setCurrentProvider,
  setCurrentReasoningEffort,
  setCurrentServiceTier
} from '@/store/session'

/**
 * Quick-start model chips on the empty chat (bottom corner). One click puts
 * that provider/model (plus its effort/fast preset) on the fresh draft, so the
 * first message runs on it without opening the model menu.
 *
 * The list is managed on Settings ▸ Modifications (`store/model-quickstart`).
 */
export function IntroQuickModels({ className }: { className?: string }) {
  const entries = useStore($quickModels)
  const currentModel = useStore($currentModel)
  const currentProvider = useStore($currentProvider)
  const models = usableQuickModels(entries)

  if (models.length === 0) {
    return null
  }

  const pick = (entry: QuickModel) => {
    setCurrentModel(entry.model)
    setCurrentProvider(entry.provider)
    markComposerSelectionManual()

    if (entry.effort) {
      setCurrentReasoningEffort(entry.effort)
    }

    setCurrentFastMode(entry.fast)
    setCurrentServiceTier(entry.fast ? 'priority' : 'normal')
  }

  return (
    <div
      aria-label="Quick start models"
      className={cn('pointer-events-auto flex flex-wrap items-center gap-1.5', className)}
      data-slot="intro-quick-models"
      role="group"
    >
      {models.map(entry => {
        const active = currentModel === entry.model && currentProvider === entry.provider

        return (
          <button
            aria-pressed={active}
            className={cn(
              'h-6 max-w-[180px] min-w-0 shrink-0 truncate rounded-full border px-2.5 text-[11px] leading-none transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active
                ? 'border-primary/60 bg-primary/10 font-medium text-foreground'
                : 'border-border/70 bg-background/50 text-muted-foreground hover:bg-accent/50 hover:text-foreground'
            )}
            data-slot="intro-quick-model"
            key={entry.id}
            onClick={() => pick(entry)}
            title={`${entry.provider} / ${entry.model}${entry.effort ? ` · effort ${entry.effort}` : ''}${entry.fast ? ' · fast' : ''}`}
            type="button"
          >
            {entry.label}
          </button>
        )
      })}
    </div>
  )
}
