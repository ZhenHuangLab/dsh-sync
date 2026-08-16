/**
 * Git Sync settings section. Official primitives + alias tokens only.
 * Renders null until the inject face lands. Refreshes from SSE, never on open alone.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
/// <reference path="./css-modules.d.ts" />
import {
  Button,
  Input,
  Modal,
  Pill,
  RiskConfirmation,
  StateDot,
  Tooltip,
  type StateDotState,
} from '@deepseek-ai/dsh-client-ui-primitives'
import { IconCodeOutline16, IconRefreshOutline16, IconSettingsOutline16 } from '@deepseek-ai/dsh-client-ui-primitives'
import { useInvoke } from '@deepseek-ai/dsh-client-web-react'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-web-react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { ApplySelection, ConflictDecision, DerivedRelation, DoctorReport, PlanItem, SyncConfig, SyncStatus } from '../shared/types.ts'
import { changeKeys, lineDiff } from '../shared/line-diff.ts'
import { profileFromRepoRel } from '../shared/types.ts'
import { api } from './api.ts'
import { GitSyncStore, messageOf, type GitSyncState } from './store.ts'
import type { GitSyncKey } from './locales.ts'
import { ReviewDiff } from './ReviewDiff.tsx'
import css from './SyncSection.module.css'

export interface GitSyncInjected {
  controller: GitSyncStore
  useSnapshot: SnapshotSelectorHook<GitSyncState>
}

export type SyncSectionProps = Partial<GitSyncInjected> & {
  t?: TranslateNS<'settings.gitSync'>
}

const RELATION_COPY: Record<DerivedRelation, GitSyncKey> = {
  UNCONFIGURED: 'unconfigured',
  UP_TO_DATE: 'upToDate',
  LOCAL_AHEAD: 'localAhead',
  REMOTE_AHEAD: 'remoteAhead',
  DIVERGED_MERGEABLE: 'diverged',
  CONFLICTED: 'conflicted',
  PENDING_EXECUTABLE_APPROVAL: 'pendingExec',
  RESTART_REQUIRED: 'restartRequired',
  INSTALL_REQUIRED: 'installRequired',
}

const ITEM_RELATION_COPY: Record<PlanItem['relation'], GitSyncKey> = {
  converged: 'relConverged',
  'local-only': 'relLocal',
  'remote-only': 'relRemote',
  conflict: 'relConflict',
  mergeable: 'relMergeable',
}

function dotOf(relation: DerivedRelation, phase: string, recovery: boolean): StateDotState {
  if (recovery || relation === 'CONFLICTED') return 'error'
  if (phase !== 'IDLE' && phase !== 'AWAITING_CONFIRMATION' && phase !== 'CONFLICT') return 'ongoing'
  if (relation === 'UP_TO_DATE') return 'done'
  return 'warning'
}

function itemDot(relation: PlanItem['relation']): StateDotState {
  if (relation === 'conflict') return 'error'
  if (relation === 'converged') return 'done'
  return 'warning'
}

export function SyncSection(props: SyncSectionProps): ReactNode {
  const { controller, useSnapshot, t } = props
  if (!controller || !useSnapshot || !t) return null
  return <SyncSectionReady controller={controller} useSnapshot={useSnapshot} t={t} />
}

function SyncSectionReady({
  controller,
  useSnapshot,
  t,
}: {
  controller: GitSyncStore
  useSnapshot: SnapshotSelectorHook<GitSyncState>
  t: TranslateNS<'settings.gitSync'>
}): ReactNode {
  const snap = useSnapshot((state) => state)
  const sync = snap.sync
  const plan = snap.plan
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [riskOpen, setRiskOpen] = useState(false)
  const [ack, setAck] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [excludedByItem, setExcludedByItem] = useState<Record<string, string[]>>({})
  const [execSelection, setExecSelection] = useState<ApplySelection | undefined>()
  const execSelectionRef = useRef(execSelection)
  execSelectionRef.current = execSelection
  const [conflictResolve, setConflictResolve] = useState<{ id: string; excluded: string[] } | undefined>()
  const conflictResolveRef = useRef(conflictResolve)
  conflictResolveRef.current = conflictResolve
  const [localRestore, setLocalRestore] = useState<ApplySelection | undefined>()
  const localRestoreRef = useRef(localRestore)
  localRestoreRef.current = localRestore
  const [batchDecision, setBatchDecision] = useState<ConflictDecision | null>(null)
  const [batchAck, setBatchAck] = useState(false)
  const [draft, setDraft] = useState<DraftConfig | null>(null)
  const [doctorReport, setDoctorReport] = useState<DoctorReport | undefined>()
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const configSig = sync ? configSignature(sync) : ''
  const syncRef = useRef(sync)
  syncRef.current = sync

  useEffect(() => {
    if (snap.status === 'idle') void controller.load()
  }, [controller, snap.status])

  useEffect(() => {
    const current = syncRef.current
    if (!current) return
    setDraft(draftFromSync(current))
  }, [configSig])

  const lockStale = Boolean(sync?.lock.stale)
  const recoveryNeeded = Boolean(sync?.recoveryRequired || lockStale)

  useEffect(() => {
    if (sync && (!sync.configured || recoveryNeeded)) setAdvancedOpen(true)
  }, [sync?.configured, recoveryNeeded])

  useEffect(() => {
    setExcludedByItem({})
    setExecSelection(undefined)
    setConflictResolve(undefined)
    setLocalRestore(undefined)
    setReviewOpen(false)
    setRiskOpen(false)
    setAck(false)
  }, [plan?.id])

  const run = async (fn: () => Promise<unknown>, ok?: string, after?: () => void): Promise<string | null> => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await fn()
      await controller.load()
      if (ok) setNotice(ok)
      after?.()
      return null
    } catch (cause) {
      const message = messageOf(cause)
      setError(message)
      return message
    } finally {
      setBusy(false)
    }
  }

  const [check, checking] = useInvoke(() => run(() => api.check()))
  const [applySafe, applyingSafe] = useInvoke(() => run(() => {
    if (!plan) return Promise.resolve()
    const items = plan.items.filter((item) =>
      item.kind === 'settings-namespace'
      && (item.relation === 'remote-only' || item.relation === 'mergeable'))
    return api.applySettings(selectionForItems(plan.id, items, excludedByItem))
  }, t('saved')))
  const [push, pushing] = useInvoke(() => run(() => api.push(), t('saved')))
  const [save, saving] = useInvoke(() => run(async () => {
    if (!draft) return
    await api.saveConfig(fromDraft(draft, t))
  }, t('savedRunDoctor')))
  const [doctor, doctoring] = useInvoke(() => run(async () => {
    setDoctorReport(await api.doctor())
  }))
  const [recover, recovering] = useInvoke(() => run(async () => {
    setDoctorReport(await api.recover())
  }, t('recovered')))
  const [approve, approving] = useInvoke(() => run(async () => {
    const restore = localRestoreRef.current
    if (restore) {
      await api.restoreLocal(restore)
      setRiskOpen(false)
      setAck(false)
      setLocalRestore(undefined)
      setExecSelection(undefined)
      return
    }
    const patch = conflictResolveRef.current
    if (patch) {
      await api.resolve(patch.id, 'take-remote', undefined, patch.excluded)
      setRiskOpen(false)
      setAck(false)
      setConflictResolve(undefined)
      setExecSelection(undefined)
      return
    }
    const selection = execSelectionRef.current
    if (!selection) return
    await api.approveExecutable(selection)
    setRiskOpen(false)
    setAck(false)
    setExecSelection(undefined)
  }, t('saved')))
  const [retry, retrying] = useInvoke(() => run(async () => undefined))

  const pending = busy || checking || applyingSafe || pushing || saving || doctoring || recovering || approving || retrying
  const relation = sync?.relation ?? 'UNCONFIGURED'
  const statusLabel = t(RELATION_COPY[relation])
  const safeItems = plan?.items.filter((item) => item.kind === 'settings-namespace' && item.relation !== 'converged' && item.relation !== 'conflict' && item.relation !== 'local-only') ?? []
  const execItems = plan?.items.filter((item) => item.fileClass !== 'safe-live' && item.relation !== 'converged' && item.relation !== 'local-only' && item.relation !== 'conflict') ?? []
  const conflicts = plan?.items.filter((item) => item.relation === 'conflict') ?? []
  const outgoing = plan?.items.filter((item) => item.relation === 'local-only') ?? []
  const hasUnappliedRemote = plan?.items.some((item) => item.relation === 'remote-only' || item.relation === 'mergeable') ?? false
  const hasChanges = conflicts.length > 0 || safeItems.length > 0 || execItems.length > 0 || outgoing.length > 0
  const canPush = Boolean(sync?.configured && !recoveryNeeded && conflicts.length === 0 && !hasUnappliedRemote && outgoing.length > 0)
  const selectedExecItems = execSelection?.ids
    ? (plan?.items ?? []).filter((item) => execSelection.ids?.includes(item.id))
    : execItems
  const execNames = selectedExecItems.map((item) => item.repoRel).join(', ') || t('none')
  const execPartial = selectedExecItems.some((item) => (execSelection?.excluded?.[item.id]?.length ?? 0) > 0)
  const execHasSelection = selectedExecItems.some((item) => selectedChangeCount(item, execSelection?.excluded?.[item.id] ?? []) > 0)
  const conflictNames = conflicts.map((item) => item.namespace ?? item.repoRel).join(', ') || t('none')
  const installProfiles = sync?.installProfiles ?? []
  const initialLoading = !sync && (snap.status === 'idle' || snap.status === 'loading')
  const initialError = !sync && snap.status === 'error'
  const dirty = Boolean(sync && draft && draftSignature(draft) !== configSig)
  const configErrors = draft ? draftValidationErrors(draft, t) : []
  const saveDisabled = pending || !dirty || configErrors.length > 0

  const checkDisabled = pending || initialLoading || recoveryNeeded
  const checkHint = sync?.recoveryRequired ? t('checkHintRecovery') : lockStale ? t('checkHintLock') : pending ? t('checkHintPending') : t('emptyPlan')

  const operationHint = (specific?: string) => {
    if (sync?.recoveryRequired) return t('applyHintRecovery')
    if (lockStale) return t('checkHintLock')
    if (!sync?.configured) return t('hintUnconfigured')
    if (pending) return t('checkHintPending')
    return specific ?? ''
  }

  const applySafeDisabled = pending || !sync?.configured || recoveryNeeded || conflicts.length > 0 || safeItems.length === 0
  const applySafeHint = operationHint(conflicts.length > 0 ? t('applyHintConflict') : safeItems.length === 0 ? t('applyHintNoSafe') : '')

  const reviewExecDisabled = pending || !sync?.configured || recoveryNeeded || conflicts.length > 0 || execItems.length === 0
  const reviewExecHint = operationHint(conflicts.length > 0 ? t('execHintConflict') : execItems.length === 0 ? t('execHintNoExec') : '')
  const execSelectedCount = execItems.reduce(
    (count, item) => count + selectedChangeCount(item, excludedByItem[item.id] ?? []),
    0,
  )
  const approveExecDisabled = reviewExecDisabled || execSelectedCount === 0
  const approveExecHint = operationHint(
    conflicts.length > 0 ? t('execHintConflict')
      : execItems.length === 0 ? t('execHintNoExec')
        : execSelectedCount === 0 ? t('reviewRequired')
          : '',
  )

  const pushDisabled = pending || !canPush
  const pushHint = operationHint(conflicts.length > 0 ? t('pushHintConflict') : hasUnappliedRemote ? t('pushHintRemote') : outgoing.length === 0 ? t('pushHintNoOutgoing') : '')

  const resolveAllDisabled = pending || recoveryNeeded
  const resolveAllHint = sync?.recoveryRequired ? t('applyHintRecovery') : lockStale ? t('checkHintLock') : pending ? t('checkHintPending') : conflicts.length === 0 ? t('resolveHintNone') : ''

  const advancedHint = dirty ? `${t('advancedTitle')} · ${t('unsavedConfig')}` : t('advancedTitle')

  return (
    <section className={css.section}>
      <header className={css.header}>
        <div className={css.headerCopy}>
          <Tooltip label={t('intro')} side="bottom" maxWidth={320}>
            <h2 className={css.title}>{t('title')}</h2>
          </Tooltip>
        </div>
        <div className={css.headerActions}>
          <Tooltip label={checkHint} side="bottom" maxWidth={260} disabled={!checkHint}>
            <Button
              variant="outline"
              size="sm"
              icon={<IconRefreshOutline16 />}
              disabled={checkDisabled}
              onClick={check}
            >
              {checking ? t('checking') : t('check')}
            </Button>
          </Tooltip>
          <Tooltip label={advancedHint} side="bottom" maxWidth={260}>
            <Button
              variant="ghost"
              size="sm"
              icon={<IconSettingsOutline16 />}
              aria-label={t('advancedTitle')}
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((value) => !value)}
            />
          </Tooltip>
        </div>
      </header>

      <div className={css.live} aria-live="polite">
        {notice && <p className={css.savedNotice}>{notice}</p>}
        {error && <p className={css.error}>{error}</p>}
        {!error && snap.error && sync && <p className={css.error}>{snap.error}</p>}
      </div>

      {initialLoading && (
        <div className={css.skeleton} aria-busy="true">
          <span className={css.skeletonLine} />
          <span className={css.skeletonLine} />
          <span className={css.skeletonLine} />
        </div>
      )}

      {initialError && (
        <div className={css.emptyBlock}>
          <p className={css.error}>{snap.error}</p>
          <Button variant="outline" size="md" disabled={pending} onClick={retry}>
            {retrying ? t('retrying') : t('retry')}
          </Button>
        </div>
      )}

      {sync && !initialLoading && !initialError && (
        <>
          <div className={css.status}>
            <div className={css.statusHeading}>
              <StateDot className={css.statusDot} state={dotOf(relation, sync.phase, recoveryNeeded)} />
              <div className={css.rowName}>{t('status')}</div>
            </div>
            <div className={css.statusBody}>
              <div className={css.statusText}>{statusLabel}</div>
              <div className={css.rowMeta}>
                {t('remote')}: {sync.remoteUrl || t('noRemote')} · {t('branch')}: {sync.branch}
                {sync.lastOperation ? ` · ${t('lastOp')}: ${sync.lastOperation.name}` : ''}
              </div>
            </div>
          </div>
          {sync.publicRemote && <p className={css.notice} role="status">{t('publicRemote')}</p>}
          {recoveryNeeded && (
            <div className={css.recoveryRow} role="status">
              <div className={css.recoveryCopy}>
                <p className={css.notice}>{sync.recoveryRequired ? t('recoveryRequired') : t('staleLockNotice')}</p>
                {lockStale && (
                  <p className={css.hint}>{sync.lock.host ?? 'unknown'} pid {sync.lock.pid ?? '?'}</p>
                )}
              </div>
              <Button variant="primary" size="sm" disabled={pending} onClick={recover}>
                {recovering ? t('recovering') : t('recover')}
              </Button>
            </div>
          )}
          {!sync.configured && <p className={css.notice}>{t('writableNotice')}</p>}
          {sync.relaunching && <p className={css.savedNotice} role="status">{t('relaunching')}</p>}

          {plan && (
            <>
              {!hasChanges && <p className={css.savedNotice}>{t('emptyState')}</p>}
              <Group title={t('conflictsTitle')} count={conflicts.length} empty={conflicts.length === 0 ? t('emptyConflicts') : undefined} actions={(
                <div className={css.groupActions}>
                  <Tooltip label={resolveAllHint} side="bottom" maxWidth={260} disabled={!resolveAllHint}>
                    <Button size="sm" variant="ghost" disabled={resolveAllDisabled} onClick={() => { setBatchAck(false); setBatchDecision('keep-local') }}>{t('keepAll')}</Button>
                  </Tooltip>
                  <Tooltip label={resolveAllHint} side="bottom" maxWidth={260} disabled={!resolveAllHint}>
                    <Button size="sm" variant="ghost" disabled={resolveAllDisabled} onClick={() => { setBatchAck(false); setBatchDecision('take-remote') }}>{t('takeAll')}</Button>
                  </Tooltip>
                </div>
              )}>
                {conflicts.length > 0 && <p className={css.hint}>{t('conflictsIntro')}</p>}
                {conflicts.map((item) => (
                  item.kind === 'settings-namespace' && item.conflicts?.length
                    ? (
                      <ItemRow key={item.id} item={item} t={t}>
                        <div className={css.pathConflictList}>
                          {item.conflicts.map((conflict) => (
                            <div className={css.pathConflictRow} key={conflict.path.join('.')}>
                              <div className={css.pathConflictCopy}>
                                <span className={css.pathConflictName}>{conflict.path.join('.')}</span>
                                <div className={css.pathConflictSides}>
                                  <pre className={css.pathConflictSide}>{t('keepLocal')}: {conflict.localText ?? t('none')}</pre>
                                  <pre className={css.pathConflictSide}>{t('takeRemote')}: {conflict.remoteText ?? t('none')}</pre>
                                </div>
                              </div>
                              <div className={css.rowActions}>
                                <Button size="sm" variant="ghost" disabled={resolveAllDisabled} onClick={() => void run(() => api.resolve(item.id, 'keep-local' satisfies ConflictDecision, conflict.path))}>{t('keepLocal')}</Button>
                                <Button size="sm" variant="ghost" disabled={resolveAllDisabled} onClick={() => void run(() => api.resolve(item.id, 'take-remote', conflict.path))}>{t('takeRemote')}</Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </ItemRow>
                    )
                    : (
                      <ItemRow
                        key={`${plan?.id}:${item.id}`}
                        item={item}
                        t={t}
                        pending={pending}
                        editable={Boolean(item.preview)}
                        hint={t('reviewConflictHint')}
                        applyLabel={t('resolveSelected')}
                        reviewLabel={t('reviewConflict')}
                        excluded={excludedByItem[item.id] ?? []}
                        onExcludedChange={(excluded) => setExcludedByItem((current) => ({ ...current, [item.id]: excluded }))}
                        onKeepLocal={() => run(() => api.resolve(item.id, 'keep-local' satisfies ConflictDecision), t('saved'))}
                        onApply={(excluded) => {
                          if (!plan) return t('conflict')
                          if (item.fileClass !== 'safe-live') {
                            setExcludedByItem((current) => ({ ...current, [item.id]: excluded }))
                            setConflictResolve({ id: item.id, excluded })
                            setExecSelection(selectionForItems(plan.id, [item], { [item.id]: excluded }, [item.id]))
                            setAck(false)
                            setRiskOpen(true)
                            return null
                          }
                          return run(
                            () => api.resolve(item.id, 'take-remote', undefined, excluded),
                            t('saved'),
                          )
                        }}
                        actions={(
                          <>
                            <Button size="sm" variant="ghost" disabled={resolveAllDisabled} onClick={() => void run(() => api.resolve(item.id, 'keep-local' satisfies ConflictDecision))}>{t('keepLocal')}</Button>
                            <Button size="sm" variant="ghost" disabled={resolveAllDisabled} onClick={() => void run(() => api.resolve(item.id, 'take-remote'))}>{t('takeRemote')}</Button>
                          </>
                        )}
                      />
                    )
                ))}
              </Group>

              <Group title={t('safeTitle')} count={safeItems.length} empty={safeItems.length === 0 ? t('emptySafe') : undefined} actions={(
                <Tooltip label={applySafeHint} side="bottom" maxWidth={260} disabled={!applySafeHint}>
                  <Button variant="outline" size="sm" disabled={applySafeDisabled} onClick={applySafe}>
                    {applyingSafe ? t('applyingSettings') : t('applySettings')}
                  </Button>
                </Tooltip>
              )}>
                {safeItems.length > 0 && <p className={css.hint}>{t('safeIntro')}</p>}
                {safeItems.map((item) => (
                  <ItemRow
                    key={`${plan?.id}:${item.id}`}
                    item={item}
                    t={t}
                    pending={pending}
                    editable
                    excluded={excludedByItem[item.id] ?? []}
                    onExcludedChange={(excluded) => setExcludedByItem((current) => ({ ...current, [item.id]: excluded }))}
                    onApply={(excluded) => {
                      if (!plan) return Promise.resolve(t('conflict'))
                      return run(
                        () => api.applySettings(selectionForItems(plan.id, [item], { [item.id]: excluded }, [item.id])),
                        t('saved'),
                      )
                    }}
                  />
                ))}
              </Group>

              <Group title={t('execTitle')} count={execItems.length} empty={execItems.length === 0 ? t('emptyExec') : undefined} actions={(
                <div className={css.groupActions}>
                  <Tooltip label={reviewExecHint} side="bottom" maxWidth={260} disabled={!reviewExecHint}>
                    <Button variant="outline" size="sm" disabled={reviewExecDisabled} onClick={() => { setAck(false); setReviewOpen(true) }}>
                      {t('reviewAllDiffs')}
                    </Button>
                  </Tooltip>
                  <Tooltip label={approveExecHint} side="bottom" maxWidth={260} disabled={!approveExecHint}>
                    <Button variant="outline" size="sm" disabled={approveExecDisabled} onClick={() => {
                      if (!plan) return
                      setExecSelection(selectionForItems(plan.id, execItems, excludedByItem))
                      setAck(false)
                      setRiskOpen(true)
                    }}>
                      {approving ? t('applyingExec') : t('approveExec')}
                    </Button>
                  </Tooltip>
                </div>
              )}>
                {execItems.length > 0 && <p className={css.hint}>{t('execIntro')}</p>}
                {execItems.map((item) => (
                  <ItemRow
                    key={`${plan?.id}:${item.id}`}
                    item={item}
                    t={t}
                    pending={pending}
                    editable
                    excluded={excludedByItem[item.id] ?? []}
                    onExcludedChange={(excluded) => setExcludedByItem((current) => ({ ...current, [item.id]: excluded }))}
                    onApply={(excluded) => {
                      if (!plan) return null
                      setExcludedByItem((current) => ({ ...current, [item.id]: excluded }))
                      setExecSelection(selectionForItems(plan.id, [item], { [item.id]: excluded }, [item.id]))
                      setAck(false)
                      setRiskOpen(true)
                      return null
                    }}
                  />
                ))}
              </Group>

              <Group title={t('outgoingTitle')} count={outgoing.length} empty={outgoing.length === 0 ? t('emptyOutgoing') : undefined} actions={(
                <Tooltip label={pushHint} side="bottom" maxWidth={260} disabled={!pushHint}>
                  <Button variant="outline" size="sm" disabled={pushDisabled} onClick={push}>
                    {pushing ? t('pushing') : t('push')}
                  </Button>
                </Tooltip>
              )}>
                {outgoing.map((item) => (
                  <ItemRow
                    key={`${plan?.id}:${item.id}`}
                    item={item}
                    t={t}
                    pending={pending}
                    editable={item.kind === 'raw-file'}
                    hint={item.kind === 'raw-file' ? t('restoreLocalHint') : t('restoreSettingsHint')}
                    applyLabel={item.kind === 'raw-file' ? t('restoreSelected') : t('restoreFromGit')}
                    reviewLabel={t('restoreFromGit')}
                    openLabel={t('restoreFromGit')}
                    actions={item.kind === 'raw-file' && sync
                      ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={pending}
                          onClick={() => void run(async () => {
                            await api.saveConfig({
                              localOnlyFiles: [...new Set([...sync.localOnlyFiles, item.repoRel])],
                            })
                            await api.check()
                          }, t('keptLocalOnly'))}
                        >
                          {t('keepLocalOnly')}
                        </Button>
                      )
                      : undefined}
                    excluded={excludedByItem[item.id] ?? []}
                    onExcludedChange={(excluded) => setExcludedByItem((current) => ({ ...current, [item.id]: excluded }))}
                    onApply={(excluded) => {
                      if (!plan) return null
                      const selection = selectionForItems(plan.id, [item], { [item.id]: excluded }, [item.id])
                      if (item.fileClass !== 'safe-live') {
                        setExcludedByItem((current) => ({ ...current, [item.id]: excluded }))
                        setLocalRestore(selection)
                        setExecSelection(selection)
                        setAck(false)
                        setRiskOpen(true)
                        return null
                      }
                      return run(() => api.restoreLocal(selection), t('restoredFromGit'))
                    }}
                  />
                ))}
              </Group>

              {(sync.installRequired || sync.restartRequired) && (
                <Group title={t('followUp')} count={installProfiles.length + (sync.restartRequired ? 1 : 0)}>
                  {installProfiles.map((profile) => (
                    <p key={profile} className={css.notice}>{t('installHint', { profile })}</p>
                  ))}
                  {sync.restartRequired && <p className={css.notice}>{t('restartHint')}</p>}
                </Group>
              )}
            </>
          )}
        </>
      )}

      {advancedOpen && (
        <section className={css.advanced}>
          <ConfigFields
            draft={draft}
            pending={pending}
            publicRemote={Boolean(sync?.publicRemote)}
            dirty={dirty}
            saveDisabled={saveDisabled}
            errors={configErrors}
            t={t}
            onChange={setDraft}
            onSave={save}
            saving={saving}
          />
          <h3 className={css.groupTitle}>{t('doctorTitle')}</h3>
          <div className={css.groupActions}>
            <Tooltip label={sync?.recoveryRequired ? t('applyHintRecovery') : lockStale ? t('checkHintLock') : ''} side="bottom" maxWidth={260} disabled={!recoveryNeeded}>
              <Button variant="outline" size="md" disabled={pending} onClick={doctor}>{doctoring ? t('doctoring') : t('doctor')}</Button>
            </Tooltip>
            <Button variant={recoveryNeeded ? 'primary' : 'outline'} size="md" disabled={pending} onClick={recover}>
              {recovering ? t('recovering') : t('recover')}
            </Button>
          </div>
          {doctorReport && (
            <ul className={css.report}>
              {doctorReport.issues.length === 0 && <li className={css.savedNotice}>{t('doctorOk')}</li>}
              {doctorReport.issues.map((issue) => (
                <li key={`${issue.code}:${issue.message}`} className={css.reportItem}>{issue.severity}: {issue.message}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      <ExecDiffReviewModal
        open={reviewOpen}
        items={execItems}
        excludedByItem={excludedByItem}
        t={t}
        onExcludedChange={(id, keys) => setExcludedByItem((current) => ({ ...current, [id]: keys }))}
        onClose={() => setReviewOpen(false)}
        onContinue={() => {
          if (!plan) return
          setReviewOpen(false)
          setExecSelection(selectionForItems(plan.id, execItems, excludedByItem))
          setAck(false)
          setRiskOpen(true)
        }}
      />

      <RiskConfirmation
        open={batchDecision !== null}
        title={batchDecision === 'keep-local' ? t('keepAllConfirmTitle') : t('takeAllConfirmTitle')}
        description={t('batchConfirmBody', { files: conflictNames })}
        acknowledgeLabel={t('batchConfirmAck')}
        cancelLabel={t('execCancel')}
        confirmLabel={batchDecision === 'keep-local' ? t('keepAll') : t('takeAll')}
        acknowledged={batchAck}
        disabled={pending}
        onAcknowledgedChange={setBatchAck}
        onCancel={() => { setBatchDecision(null); setBatchAck(false) }}
        onConfirm={() => {
          const decision = batchDecision
          if (!decision) return
          void run(async () => {
            for (const item of conflicts) await api.resolve(item.id, decision)
          }, t('saved'), () => {
            setBatchDecision(null)
            setBatchAck(false)
          })
        }}
      />

      <RiskConfirmation
        open={riskOpen}
        title={t(localRestore ? 'restoreRiskTitle' : 'execRiskTitle')}
        description={t(
          localRestore
            ? (execPartial ? 'restoreRiskBodyPartial' : 'restoreRiskBody')
            : (execPartial ? 'execRiskBodyPartial' : 'execRiskBody'),
          { files: execNames },
        )}
        acknowledgeLabel={t('execAck')}
        cancelLabel={t('execCancel')}
        confirmLabel={approving ? t('applyingExec') : t(localRestore ? 'restoreFromGit' : 'execConfirm')}
        acknowledged={ack}
        disabled={pending || !execHasSelection}
        onAcknowledgedChange={setAck}
        onCancel={() => {
          setRiskOpen(false)
          setAck(false)
          setConflictResolve(undefined)
          setLocalRestore(undefined)
          setExecSelection(undefined)
        }}
        onConfirm={approve}
      />
    </section>
  )
}

function Group({
  title,
  count,
  actions,
  empty,
  children,
}: {
  title: ReactNode
  count: number
  actions?: ReactNode
  empty?: ReactNode
  children?: ReactNode
}): ReactNode {
  return (
    <section className={css.group}>
      <div className={css.groupHeading}>
        <h3 className={css.groupTitle}>{title}</h3>
        <span className={css.groupCount}>{count}</span>
      </div>
      {actions}
      {children}
      {empty && <p className={css.hint}>{empty}</p>}
    </section>
  )
}

function TokenInput({
  value,
  disabled,
  ariaLabel,
  removeLabel,
  onChange,
}: {
  value: string
  disabled: boolean
  ariaLabel: string
  removeLabel: (token: string) => string
  onChange: (value: string) => void
}): ReactNode {
  const [draft, setDraft] = useState('')
  const tokens = value.split(',').map((item) => item.trim()).filter(Boolean)

  const commit = (raw: string) => {
    const additions = raw.split(',').map((item) => item.trim()).filter(Boolean)
    if (additions.length > 0) {
      const next = [...tokens]
      for (const addition of additions) {
        if (!next.includes(addition)) next.push(addition)
      }
      onChange(next.join(', '))
    }
    setDraft('')
  }

  return (
    <div className={css.tokenField}>
      {tokens.map((token) => (
        <Pill key={token} disabled={disabled} aria-label={removeLabel(token)} onClick={() => onChange(tokens.filter((item) => item !== token).join(', '))}>
          {token} ×
        </Pill>
      ))}
      <input
        className={`${css.nativeControl} ${css.tokenNative}`}
        value={draft}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault()
            commit(draft)
          } else if (event.key === 'Backspace' && draft === '' && tokens.length > 0) {
            onChange(tokens.slice(0, -1).join(', '))
          }
        }}
      />
    </div>
  )
}

function ConfigFields({
  draft,
  pending,
  publicRemote,
  dirty,
  saveDisabled,
  errors,
  t,
  onChange,
  onSave,
  saving,
}: {
  draft: DraftConfig | null
  pending: boolean
  publicRemote: boolean
  dirty: boolean
  saveDisabled: boolean
  errors: string[]
  t: TranslateNS<'settings.gitSync'>
  onChange: (draft: DraftConfig) => void
  onSave: () => void
  saving: boolean
}): ReactNode {
  if (!draft) return null
  return (
    <>
      <h3 className={css.groupTitle}>{t('configTitle')}</h3>
      <label className={css.field}>
        <Tooltip label={t('remoteHint')} side="bottom" maxWidth={280}>
          <span className={css.label}>{t('remoteUrl')}</span>
        </Tooltip>
        <Input value={draft.remoteUrl} onChange={(event) => onChange({ ...draft, remoteUrl: event.target.value })} disabled={pending} />
      </label>
      <label className={css.field}>
        <span className={css.label}>{t('branchLabel')}</span>
        <Input value={draft.branch} onChange={(event) => onChange({ ...draft, branch: event.target.value })} disabled={pending} />
      </label>
      <label className={css.field}>
        <span className={css.label}>{t('payloadRoot')}</span>
        <select className={css.nativeControl} value={draft.payloadRoot} disabled={pending} onChange={(event) => onChange({ ...draft, payloadRoot: event.target.value === '.' ? '.' : 'payload' })}>
          <option value="payload">{t('payloadPayload')}</option>
          <option value=".">{t('payloadDot')}</option>
        </select>
      </label>
      <label className={css.field}>
        <Tooltip label={t('namespacesHint')} side="bottom" maxWidth={280}>
          <span className={css.label}>{t('namespaces')}</span>
        </Tooltip>
        <TokenInput value={draft.selectedNamespaces} disabled={pending} ariaLabel={t('namespaces')} removeLabel={(token) => t('removeToken', { token })} onChange={(value) => onChange({ ...draft, selectedNamespaces: value })} />
      </label>
      <label className={css.field}>
        <Tooltip label={t('localOnlyPathsHint')} side="bottom" maxWidth={320}>
          <span className={css.label}>{t('localOnlyPathsTitle')}</span>
        </Tooltip>
        <textarea
          className={`${css.nativeControl} ${css.textareaControl}`}
          value={draft.localOnlyPathsText}
          rows={6}
          disabled={pending}
          onChange={(event) => onChange({ ...draft, localOnlyPathsText: event.target.value })}
        />
      </label>
      <label className={css.field}>
        <Tooltip label={t('localOnlyFilesHint')} side="bottom" maxWidth={320}>
          <span className={css.label}>{t('localOnlyFilesTitle')}</span>
        </Tooltip>
        <TokenInput
          value={draft.localOnlyFiles}
          disabled={pending}
          ariaLabel={t('localOnlyFilesTitle')}
          removeLabel={(token) => t('removeToken', { token })}
          onChange={(value) => onChange({ ...draft, localOnlyFiles: value })}
        />
      </label>
      <label className={css.checkRow}>
        <input className={css.nativeControl} type="checkbox" checked={draft.web} disabled={pending} onChange={(event) => onChange({ ...draft, web: event.target.checked })} />
        {t('profileWeb')}
      </label>
      <label className={css.checkRow}>
        <input className={css.nativeControl} type="checkbox" checked={draft.headless} disabled={pending} onChange={(event) => onChange({ ...draft, headless: event.target.checked })} />
        {t('profileHeadless')}
      </label>
      <label className={css.field}>
        <Tooltip label={t('agentPresetsHint')} side="bottom" maxWidth={320}>
          <span className={css.label}>{t('agentPresets')}</span>
        </Tooltip>
        <TokenInput
          value={draft.selectedAgentPresets}
          disabled={pending}
          ariaLabel={t('agentPresets')}
          removeLabel={(token) => t('removeToken', { token })}
          onChange={(value) => onChange({ ...draft, selectedAgentPresets: value })}
        />
      </label>
      <label className={css.checkRow}>
        <input className={css.nativeControl} type="checkbox" checked={draft.includeHomePatch} disabled={pending} onChange={(event) => onChange({ ...draft, includeHomePatch: event.target.checked })} />
        {t('includeHomePatch')}
      </label>
      <label className={css.checkRow}>
        <input className={css.nativeControl} type="checkbox" checked={draft.autoApplySafeSettings} disabled={pending} onChange={(event) => onChange({ ...draft, autoApplySafeSettings: event.target.checked })} />
        {t('autoSafe')}
      </label>
      {publicRemote && (
        <label className={css.checkRow}>
          <input className={css.nativeControl} type="checkbox" checked={draft.publicRemoteWarningAck} disabled={pending} onChange={(event) => onChange({ ...draft, publicRemoteWarningAck: event.target.checked })} />
          {t('ackPublic')}
        </label>
      )}
      <label className={css.field}>
        <span className={css.label}>{t('periodic')}</span>
        <input
          className={`${css.nativeControl} ${css.numberControl}`}
          type="number"
          min={0}
          max={1440}
          step={1}
          value={draft.periodicFetchMinutes}
          disabled={pending}
          onChange={(event) => onChange({ ...draft, periodicFetchMinutes: event.target.value })}
        />
      </label>
      <label className={css.field}>
        <Tooltip label={t('trustedHint')} side="bottom" maxWidth={280}>
          <span className={css.label}>{t('trustedHosts')}</span>
        </Tooltip>
        <TokenInput value={draft.trustedHosts} disabled={pending} ariaLabel={t('trustedHosts')} removeLabel={(token) => t('removeToken', { token })} onChange={(value) => onChange({ ...draft, trustedHosts: value })} />
      </label>
      {dirty && <p className={css.notice}>{t('unsavedConfig')}</p>}
      {errors.map((message) => (
        <p key={message} className={css.error}>{message}</p>
      ))}
      <div className={css.groupActions}>
        <Button variant="primary" size="md" disabled={saveDisabled} onClick={onSave}>
          {saving ? t('saving') : t('saveConfig')}
        </Button>
      </div>
    </>
  )
}

function ExecDiffReviewModal({
  open,
  items,
  excludedByItem,
  t,
  onExcludedChange,
  onClose,
  onContinue,
}: {
  open: boolean
  items: PlanItem[]
  excludedByItem: Record<string, string[]>
  t: TranslateNS<'settings.gitSync'>
  onExcludedChange: (id: string, keys: string[]) => void
  onClose: () => void
  onContinue: () => void
}): ReactNode {
  const selected = items.reduce(
    (count, item) => count + selectedChangeCount(item, excludedByItem[item.id] ?? []),
    0,
  )
  const total = items.reduce((count, item) => count + totalChangeCount(item), 0)
  const canApply = selected > 0

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('reviewAllDiffs')}
      closeLabel={t('close')}
      description={t('execIntro')}
      className={css.reviewModal}
      contentClassName={css.reviewModalContent}
      footer={(
        <div className={css.modalActions}>
          <Button variant="ghost" size="md" onClick={onClose}>{t('execCancel')}</Button>
          <Button variant="primary" size="md" disabled={!canApply} onClick={onContinue}>
            {selected === total ? t('approveExec') : t('applyPatched')}
          </Button>
        </div>
      )}
    >
      <div className={css.reviewToolbar}>
        <p className={css.reviewDiffSummary} role="status" aria-atomic="true">
          {t('reviewSelected', { applied: selected, total })}
        </p>
        <div className={css.reviewToolbarActions}>
          <Button
            variant="ghost"
            size="sm"
            disabled={selected === total}
            onClick={() => {
              for (const item of items) onExcludedChange(item.id, [])
            }}
          >
            {t('selectAllChanges')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={selected === 0}
            onClick={() => {
              for (const item of items) onExcludedChange(item.id, itemChangeKeys(item))
            }}
          >
            {t('deselectAllChanges')}
          </Button>
        </div>
      </div>
      <div className={css.reviewList}>
        {items.map((item) => (
          item.preview
            ? (
              <ReviewDiff
                key={item.id}
                path={item.preview.path}
                oldText={item.preview.oldText}
                newText={item.preview.newText}
                excluded={excludedByItem[item.id] ?? []}
                editable
                t={t}
                onExcludedChange={(keys) => onExcludedChange(item.id, keys)}
              />
            )
            : <p key={item.id} className={css.hint}>{t('none')}</p>
        ))}
      </div>
      {!canApply && <p className={css.hint}>{t('reviewRequired')}</p>}
    </Modal>
  )
}

function ItemRow({
  item,
  actions,
  children,
  t,
  editable = false,
  pending = false,
  excluded = [],
  hint,
  applyLabel,
  reviewLabel,
  openLabel,
  onExcludedChange,
  onKeepLocal,
  onApply,
}: {
  item: PlanItem
  actions?: ReactNode
  children?: ReactNode
  t: TranslateNS<'settings.gitSync'>
  editable?: boolean
  pending?: boolean
  excluded?: string[]
  hint?: string
  applyLabel?: string
  reviewLabel?: string
  openLabel?: string
  onExcludedChange?: (excluded: string[]) => void
  onKeepLocal?: () => Promise<string | null> | string | null
  onApply?: (excluded: string[]) => Promise<string | null> | string | null
}): ReactNode {
  const [open, setOpen] = useState(false)
  const [applyError, setApplyError] = useState<string | null>(null)
  const profile = profileFromRepoRel(item.repoRel)
  const preview = item.preview
  const selected = selectedChangeCount(item, excluded)
  const canApply = Boolean(onApply && (!editable || selected > 0) && !pending)

  return (
    <div>
      <div className={css.row}>
        <StateDot className={css.rowDot} state={itemDot(item.relation)} />
        <div className={css.rowBody}>
          <ItemName item={item} t={t} profile={profile} />
          <div className={css.rowMeta}>{t(ITEM_RELATION_COPY[item.relation])}</div>
        </div>
        {(actions || item.preview || (openLabel && onApply)) && (
          <div className={css.rowActions}>
            {actions}
            {(item.preview || (openLabel && onApply)) && (
              <Tooltip label={reviewLabel ?? t('reviewDiffs')} side="bottom" maxWidth={240}>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={openLabel ? undefined : <IconCodeOutline16 />}
                  aria-label={reviewLabel ?? t('reviewDiffs')}
                  onClick={() => { setApplyError(null); setOpen(true) }}
                >
                  {openLabel}
                </Button>
              </Tooltip>
            )}
          </div>
        )}
      </div>
      {children}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={item.preview?.path ?? item.repoRel}
        closeLabel={t('close')}
        className={css.reviewModal}
        contentClassName={css.reviewModalContent}
        footer={onApply
          ? (
            <div className={css.modalActions}>
              <Button variant="ghost" size="md" onClick={() => setOpen(false)}>{t('execCancel')}</Button>
              {onKeepLocal && (
                <Button
                  variant="ghost"
                  size="md"
                  disabled={pending}
                  onClick={() => {
                    void (async () => {
                      setApplyError(null)
                      const message = await onKeepLocal()
                      if (message) setApplyError(message)
                      else setOpen(false)
                    })()
                  }}
                >
                  {t('keepLocal')}
                </Button>
              )}
              <Button
                variant="primary"
                size="md"
                disabled={!canApply}
                onClick={() => {
                  void (async () => {
                    setApplyError(null)
                    const message = await onApply(excluded)
                    if (message) setApplyError(message)
                    else setOpen(false)
                  })()
                }}
              >
                {applyLabel ?? t('applyPatched')}
              </Button>
            </div>
          )
          : undefined}
      >
        {preview && (
          <ReviewDiff
            path={preview.path}
            oldText={preview.oldText}
            newText={preview.newText}
            excluded={excluded}
            editable={editable}
            t={t}
            hint={hint}
            onExcludedChange={editable ? onExcludedChange : undefined}
          />
        )}
        {applyError && <p className={css.error} role="alert">{applyError}</p>}
      </Modal>
    </div>
  )
}

interface DraftConfig {
  remoteUrl: string
  branch: string
  payloadRoot: 'payload' | '.'
  selectedNamespaces: string
  localOnlyPathsText: string
  localOnlyFiles: string
  web: boolean
  headless: boolean
  selectedAgentPresets: string
  includeHomePatch: boolean
  autoApplySafeSettings: boolean
  periodicFetchMinutes: string
  trustedHosts: string
  publicRemoteWarningAck: boolean
}

function draftFromSync(sync: SyncStatus): DraftConfig {
  return {
    remoteUrl: sync.remoteUrl,
    branch: sync.branch,
    payloadRoot: sync.payloadRoot,
    selectedNamespaces: sync.selectedNamespaces.join(', '),
    localOnlyPathsText: encodeLocalOnlyPaths(sync.localOnlyPaths),
    localOnlyFiles: sync.localOnlyFiles.join(', '),
    web: sync.selectedProfiles.includes('web'),
    headless: sync.selectedProfiles.includes('headless'),
    selectedAgentPresets: sync.selectedAgentPresets.join(', '),
    includeHomePatch: sync.includeHomePatch,
    autoApplySafeSettings: sync.autoApplySafeSettings,
    periodicFetchMinutes: String(sync.periodicFetchMinutes),
    trustedHosts: sync.trustedHosts.join(', '),
    publicRemoteWarningAck: sync.publicRemoteWarningAck,
  }
}

function configSignature(sync: SyncStatus): string {
  return [
    sync.remoteUrl.trim(),
    sync.branch.trim(),
    sync.payloadRoot,
    sync.selectedNamespaces.map((item) => item.trim()).filter(Boolean).join(','),
    encodeLocalOnlyPaths(sync.localOnlyPaths),
    sync.localOnlyFiles.map((item) => item.trim()).filter(Boolean).sort().join(','),
    [...sync.selectedProfiles].sort().join(','),
    sync.selectedAgentPresets.map((item) => item.trim()).filter(Boolean).sort().join(','),
    String(sync.includeHomePatch),
    String(sync.autoApplySafeSettings),
    String(sync.periodicFetchMinutes),
    sync.trustedHosts.map((item) => item.trim()).filter(Boolean).join(','),
    String(sync.publicRemoteWarningAck),
  ].join('\0')
}

function draftSignature(draft: DraftConfig): string {
  const profiles = [draft.web ? 'web' : '', draft.headless ? 'headless' : ''].filter(Boolean).sort()
  return [
    draft.remoteUrl.trim(),
    draft.branch.trim(),
    draft.payloadRoot,
    draft.selectedNamespaces.split(',').map((item) => item.trim()).filter(Boolean).join(','),
    draft.localOnlyPathsText.trim(),
    draft.localOnlyFiles.split(',').map((item) => item.trim()).filter(Boolean).sort().join(','),
    profiles.join(','),
    draft.selectedAgentPresets.split(',').map((item) => item.trim()).filter(Boolean).sort().join(','),
    String(draft.includeHomePatch),
    String(draft.autoApplySafeSettings),
    String(Number(draft.periodicFetchMinutes) || 0),
    draft.trustedHosts.split(',').map((item) => item.trim()).filter(Boolean).join(','),
    String(draft.publicRemoteWarningAck),
  ].join('\0')
}

function ItemName({ item, t, profile }: { item: PlanItem; t: TranslateNS<'settings.gitSync'>; profile?: string }): ReactNode {
  const name = item.namespace ?? item.repoRel
  const hint = item.installRequired && profile
    ? t('willInstall', { profile })
    : item.restartRequired
      ? t('willRestart')
      : undefined
  if (!hint) return <div className={css.rowName}>{name}</div>
  return (
    <Tooltip label={hint} side="bottom" maxWidth={280}>
      <div className={css.rowName}>{name}</div>
    </Tooltip>
  )
}

function fromDraft(draft: DraftConfig, t: TranslateNS<'settings.gitSync'>): Partial<SyncConfig> {
  const localOnlyPaths = parseLocalOnlyPaths(draft.localOnlyPathsText)
  if (localOnlyPaths === null) throw new Error(t('localOnlyInvalid'))
  const profiles: Array<'web' | 'headless'> = []
  if (draft.web) profiles.push('web')
  if (draft.headless) profiles.push('headless')
  return {
    remoteUrl: draft.remoteUrl.trim(),
    branch: draft.branch.trim() || 'main',
    payloadRoot: draft.payloadRoot,
    selectedNamespaces: draft.selectedNamespaces.split(',').map((item) => item.trim()).filter(Boolean),
    localOnlyPaths,
    localOnlyFiles: draft.localOnlyFiles.split(',').map((item) => item.trim()).filter(Boolean),
    selectedProfiles: profiles,
    selectedAgentPresets: draft.selectedAgentPresets.split(',').map((item) => item.trim()).filter(Boolean),
    includeHomePatch: draft.includeHomePatch,
    autoApplySafeSettings: draft.autoApplySafeSettings,
    periodicFetchMinutes: Number(draft.periodicFetchMinutes) || 0,
    trustedHosts: draft.trustedHosts.split(',').map((item) => item.trim()).filter(Boolean),
    publicRemoteWarningAck: draft.publicRemoteWarningAck,
  }
}

function unquoteYamlScalar(value: string): string {
  const text = value.trim()
  if (text.length >= 2 && ((text.startsWith('\"') && text.endsWith('\"')) || (text.startsWith("'") && text.endsWith("'")))) {
    return text.slice(1, -1)
  }
  return text
}

function encodeLocalOnlyPaths(paths: Record<string, string[]>): string {
  const namespaces = Object.keys(paths).sort()
  return namespaces.map((ns) => {
    const entries = [...(paths[ns] ?? [])]
    if (entries.length === 0) return `${ns}: []`
    return `${ns}:\n${entries.map((path) => `  - ${path}`).join('\n')}`
  }).join('\n')
}

function parseLocalOnlyPaths(text: string): Record<string, string[]> | null {
  if (text.trim() === '') return {}
  const result: Record<string, string[]> = {}
  let current: string | null = null
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim()
    if (line === '') continue
    const emptyList = /^([^:]+):\s*\[\]$/.exec(line)
    if (emptyList) {
      const ns = unquoteYamlScalar(emptyList[1] ?? '')
      if (!ns) return null
      result[ns] = []
      current = null
      continue
    }
    const namespace = /^([^:]+):$/.exec(line)
    if (namespace) {
      const ns = unquoteYamlScalar(namespace[1] ?? '')
      if (!ns) return null
      result[ns] = []
      current = ns
      continue
    }
    if (current) {
      const item = /^-\s*(.+)$/.exec(line)
      if (item?.[1]) {
        result[current]?.push(unquoteYamlScalar(item[1]))
        continue
      }
      return null
    }
    return null
  }
  return result
}

function itemChangeKeys(item: PlanItem): string[] {
  if (!item.preview) return []
  return changeKeys(lineDiff(item.preview.oldText, item.preview.newText))
}

function totalChangeCount(item: PlanItem): number {
  if (!item.preview) return 0
  const keys = itemChangeKeys(item)
  return keys.length > 0 ? keys.length : 1
}

function selectedChangeCount(item: PlanItem, excluded: readonly string[]): number {
  if (!item.preview) return 0
  const keys = itemChangeKeys(item)
  const changes = keys.length > 0 ? keys : ['file-change']
  const excludedSet = new Set(excluded)
  return changes.filter((key) => !excludedSet.has(key)).length
}

function selectionForItems(
  planId: string,
  items: readonly PlanItem[],
  excludedByItem: Readonly<Record<string, string[]>>,
  ids: string[] = items.map((item) => item.id),
): ApplySelection {
  const excluded: Record<string, string[]> = {}
  for (const item of items) {
    const keys = excludedByItem[item.id]
    if (keys && keys.length > 0) excluded[item.id] = keys
  }
  return {
    planId,
    ids,
    excluded: Object.keys(excluded).length > 0 ? excluded : undefined,
  }
}

function draftValidationErrors(draft: DraftConfig, t: TranslateNS<'settings.gitSync'>): string[] {
  const errors: string[] = []
  if (/^https?:\/\/[^/\s]+@/i.test(draft.remoteUrl.trim())) {
    errors.push(t('remoteInvalidUserinfo'))
  }
  const periodic = Number(draft.periodicFetchMinutes)
  if (!Number.isInteger(periodic) || periodic < 0 || periodic > 1440) {
    errors.push(t('periodicInvalid'))
  }
  if (parseLocalOnlyPaths(draft.localOnlyPathsText) === null) {
    errors.push(t('localOnlyInvalid'))
  }
  return errors
}
