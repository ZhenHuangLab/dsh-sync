import { useMemo, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import './locales.ts'
import { changeKeys, lineDiff } from '../shared/line-diff.ts'
import css from './SyncSection.module.css'

export function ReviewDiff({
  path,
  oldText,
  newText,
  excluded,
  editable,
  t,
  hint,
  onExcludedChange,
}: {
  path: string
  oldText: string | null
  newText: string
  excluded: readonly string[]
  editable: boolean
  t: TranslateNS<'settings.gitSync'>
  hint?: string
  onExcludedChange?: (next: string[]) => void
}): ReactNode {
  const lines = useMemo(() => lineDiff(oldText, newText), [oldText, newText])
  const keys = useMemo(() => changeKeys(lines), [lines])
  const excludedSet = useMemo(() => new Set(excluded), [excluded])
  const fileOnlyChange = keys.length === 0
  const total = fileOnlyChange ? 1 : keys.length
  const applied = fileOnlyChange ? 1 : keys.filter((key) => !excludedSet.has(key)).length

  const toggle = (key: string) => {
    if (!onExcludedChange) return
    const next = new Set(excludedSet)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    onExcludedChange([...next])
  }

  return (
    <div className={css.reviewDiff}>
      <div className={css.reviewDiffToolbar}>
        <strong>{path}</strong>
        <div className={css.reviewDiffToolbarMeta}>
          <span className={css.reviewDiffSummary} role="status" aria-atomic="true">
            {t('reviewSelected', { applied, total })}
          </span>
          {editable && keys.length > 0 && onExcludedChange && (
            <div className={css.reviewDiffToolbarActions}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={applied === total}
                onClick={() => onExcludedChange([])}
              >
                {t('selectAllChanges')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={applied === 0}
                onClick={() => onExcludedChange([...keys])}
              >
                {t('deselectAllChanges')}
              </Button>
            </div>
          )}
        </div>
      </div>
      {editable && <p className={css.reviewDiffHint}>{hint ?? t('reviewToggleHint')}</p>}
      {fileOnlyChange && <p className={css.reviewDiffHint}>{t('reviewFileOnlyChange')}</p>}
      <div className={css.reviewDiffLines}>
        {lines.map((line, index) => {
          const key = line.key
          const off = Boolean(key && excludedSet.has(key))
          const marker = line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : ' '
          return (
            <div
              key={key ?? `eq:${line.oldIndex}:${line.newIndex}:${index}`}
              className={css.reviewDiffLine}
              data-kind={line.kind}
              data-excluded={off || undefined}
            >
              <span className={css.reviewDiffChangeMeta}>
                {editable && key
                  ? (
                    <button
                      type="button"
                      className={css.reviewDiffToggle}
                      aria-pressed={!off}
                      aria-label={line.kind === 'add'
                        ? (off ? t('toggleIncludeAdd') : t('toggleExcludeAdd'))
                        : (off ? t('toggleIncludeDel') : t('toggleExcludeDel'))}
                      onClick={() => toggle(key)}
                    >
                      {marker}
                    </button>
                  )
                  : <span className={css.reviewDiffMarker} aria-hidden="true">{marker}</span>}
                <span className={css.reviewDiffLineNumber} aria-hidden="true">
                  {line.kind === 'add' ? line.newIndex : line.oldIndex}
                </span>
              </span>
              <pre className={css.reviewDiffText}>{line.text === '' ? ' ' : line.text}</pre>
            </div>
          )
        })}
        {lines.length === 0 && <div className={css.reviewDiffEmpty}>{t('none')}</div>}
      </div>
    </div>
  )
}
