import { REASONING_EFFORTS } from '@hermes/shared'
import { useStore } from '@nanostores/react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Plus, Trash2, Zap } from '@/lib/icons'
import { cn } from '@/lib/utils'
import {
  $quickModels,
  addQuickModel,
  DEFAULT_QUICK_MODELS,
  removeQuickModel,
  resetQuickModels,
  updateQuickModel,
  type QuickModel
} from '@/store/model-quickstart'

import { SectionHeading } from './primitives'

// Radix Select refuses an empty-string item value, so '' (inherit) travels
// through the control as this sentinel.
const INHERIT = '__inherit__'

const EFFORT_LABELS: Record<string, string> = {
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra High',
  max: 'Max',
  ultra: 'Ultra'
}

const EFFORT_OPTIONS: readonly { label: string; value: string }[] = [
  { label: 'Inherit default', value: INHERIT },
  { label: 'Thinking off', value: 'none' },
  ...REASONING_EFFORTS.map(level => ({ label: EFFORT_LABELS[level] ?? level, value: level }))
]

function FieldLabel({ children }: { children: string }) {
  return <span className="mb-1 block text-[0.68rem] font-medium text-muted-foreground">{children}</span>
}

function QuickModelRow({ entry }: { entry: QuickModel }) {
  const effortValue = entry.effort || INHERIT
  const thinkingOn = entry.effort !== 'none'

  return (
    <div
      className="mb-2 rounded-lg border border-(--ui-stroke-secondary) bg-(--ui-bg-tertiary) p-2.5"
      data-slot="quick-model-row"
    >
      <div className="flex items-center gap-2">
        <Input
          aria-label="Button label"
          className="h-8 min-w-0 flex-1 text-xs font-medium"
          onChange={event => updateQuickModel(entry.id, { label: event.target.value })}
          placeholder="Label on the chip"
          size="sm"
          value={entry.label}
        />
        <Button
          aria-label="Remove model"
          className="shrink-0 text-(--ui-text-tertiary) hover:text-destructive"
          onClick={() => removeQuickModel(entry.id)}
          size="xs"
          variant="ghost"
        >
          <Trash2 className="size-3.5" />
        </Button>
      </div>

      <div className="mt-2 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
        <label className="min-w-0">
          <FieldLabel>Provider</FieldLabel>
          <Input
            className="h-8 font-mono text-xs"
            onChange={event => updateQuickModel(entry.id, { provider: event.target.value })}
            placeholder="opencode-go / anthropic / openai-api"
            size="sm"
            spellCheck={false}
            value={entry.provider}
          />
        </label>
        <label className="min-w-0">
          <FieldLabel>Model</FieldLabel>
          <Input
            className="h-8 font-mono text-xs"
            onChange={event => updateQuickModel(entry.id, { model: event.target.value })}
            placeholder="claude-opus-5-5"
            size="sm"
            spellCheck={false}
            value={entry.model}
          />
        </label>
        <div className="min-w-0">
          <FieldLabel>Effort</FieldLabel>
          <Select
            onValueChange={value =>
              updateQuickModel(entry.id, { effort: value === INHERIT ? '' : value })
            }
            value={effortValue}
          >
            <SelectTrigger aria-label="Effort" className="h-8 w-[150px] text-xs" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EFFORT_OPTIONS.map(option => (
                <SelectItem className="text-xs" key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <label className="flex items-center gap-2">
          <Switch
            checked={thinkingOn}
            onCheckedChange={checked =>
              updateQuickModel(entry.id, {
                effort: checked ? (entry.effort && entry.effort !== 'none' ? entry.effort : 'medium') : 'none'
              })
            }
            size="xs"
          />
          Thinking
        </label>
        <label className="flex items-center gap-2">
          <Switch
            checked={entry.fast}
            onCheckedChange={checked => updateQuickModel(entry.id, { fast: checked })}
            size="xs"
          />
          Fast
        </label>
        <span className="ml-auto font-mono text-[0.68rem] text-muted-foreground/70">
          {entry.provider && entry.model ? `${entry.provider} / ${entry.model}` : 'provider and model required'}
        </span>
      </div>
    </div>
  )
}

/**
 * Settings ▸ Modifications ▸ Quick start models: the provider/model chips the
 * empty chat shows in its bottom corner. Managed desktop-locally
 * (`store/model-quickstart`), so adding OpenAI (or anything else) needs no
 * backend — only a provider slug and a model id.
 */
export function QuickModelsSettings() {
  const models = useStore($quickModels)
  const isDefault = JSON.stringify(models) === JSON.stringify(DEFAULT_QUICK_MODELS)

  return (
    <div className="mt-6" data-slot="quick-models-settings">
      <SectionHeading
        aside={
          <div className="flex items-center gap-1.5">
            {!isDefault && (
              <Button onClick={() => resetQuickModels()} size="xs" variant="ghost">
                Reset to defaults
              </Button>
            )}
            <Button onClick={() => addQuickModel()} size="xs" variant="outline">
              <Plus className="size-3.5" />
              Add model
            </Button>
          </div>
        }
        icon={Zap}
        meta={`${models.length} model(s)`}
        title="Quick start models"
      />

      <p className="mb-2.5 text-xs text-muted-foreground">
        The model chips on the new-chat page (bottom-left corner): one click puts that provider/model — plus the
        effort and Fast choice set here — on the fresh draft. Add any provider by its slug (e.g.{' '}
        <code>openai-api</code>) and model id, or <code>anthropic</code> / <code>opencode-go</code>.
      </p>

      {models.length === 0 && (
        <p className={cn('text-xs text-muted-foreground italic')}>No quick-start models — the strip is hidden.</p>
      )}

      {models.map(entry => (
        <QuickModelRow entry={entry} key={entry.id} />
      ))}
    </div>
  )
}
