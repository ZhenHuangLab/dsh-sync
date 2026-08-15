/**
 * Git Sync settings section. Official primitives + alias tokens only.
 * Renders null until the inject face lands. Refreshes from SSE, never on open alone.
 */
import { useEffect, useState, type ReactNode } from 'react'
import {
  Button,
  DiffBlock,
  DisclosureRow,
  Input,
  RiskConfirmation,
  StateDot,
  type StateDotState,
} from '@deepseek-ai/dsh-client-ui-primitives'
import { IconRefreshOutline16 } from '@deepseek-ai/dsh-client-ui-primitives'
import { useInvoke } from '@deepseek-ai/dsh-client-web-react'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-web-react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import clsx from 'clsx'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { ConflictDecision, DerivedRelation, DoctorReport, PlanItem, SyncConfig } from '../shared/types.ts'
import { api } from './api.ts'
import { GitSyncStore, messageOf, type GitSyncState } from './store.ts'
import type { GitSyncKey } from './locales.ts'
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

function dotOf(relation: DerivedRelation, phase: string, recovery: boolean): StateDotState {
  if (recovery || relation === 'CONFLICTED') return 'error'
  if (phase !== 'IDLE' && phase !== 'AWAITING_CONFIRMATION' && phase !== 'CONFLICT') return 'ongoing'
  if (relation === 'UP_TO_DATE') return 'done'
  if (relation === 'UNCONFIGURED' || relation === 'PENDING_EXECUTABLE_APPROVAL') return 'warning'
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
  const [riskOpen, setRiskOpen] = useState(false)
  const [ack, setAck] = useState(false)
  const [draft, setDraft] = useState<DraftConfig | null>(null)
  const [doctorReport, setDoctorReport] = useState<DoctorReport | undefined>()

  useEffect(() => {
    if (snap.status === 'idle') void controller.load()
  }, [controller, snap.status])

  useEffect(() => {
    if (!sync) return
    setDraft({
      remoteUrl: sync.remoteUrl,
      branch: sync.branch,
      payloadRoot: sync.payloadRoot,
      selectedNamespaces: sync.selectedNamespaces.join(', '),
      web: sync.selectedProfiles.includes('web'),
      headless: sync.selectedProfiles.includes('headless'),
      includeAgentPresets: sync.includeAgentPresets,
      includeHomePatch: sync.includeHomePatch,
      autoApplySafeSettings: sync.autoApplySafeSettings,
      periodicFetchMinutes: String(sync.periodicFetchMinutes),
      trustedHosts: sync.trustedHosts.join(', '),
      publicRemoteWarningAck: sync.publicRemoteWarningAck,
    })
  }, [sync])

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setError(null)
    setNotice(null)
    try {
      await fn()
      await controller.load()
      if (ok) setNotice(ok)
    } catch (cause) {
      setError(messageOf(cause))
    }
  }

  const [check, checking] = useInvoke(() => run(() => api.check()))
  const [applySafe, applyingSafe] = useInvoke(() => run(() => api.applySettings(), t('saved')))
  const [push, pushing] = useInvoke(() => run(() => api.push(), t('saved')))
  const [save, saving] = useInvoke(() => run(async () => {
    if (!draft) return
    await api.saveConfig(fromDraft(draft))
  }, t('saved')))
  const [doctor, doctoring] = useInvoke(() => run(async () => {
    setDoctorReport(await api.doctor())
  }))
  const [recover, recovering] = useInvoke(() => run(() => api.recover(), t('saved')))
  const [approve, approving] = useInvoke(() => run(async () => {
    await api.approveExecutable()
    setRiskOpen(false)
    setAck(false)
  }, t('saved')))

  const pending = checking || applyingSafe || pushing || saving || doctoring || recovering || approving
  const relation = sync?.relation ?? 'UNCONFIGURED'
  const statusLabel = t(RELATION_COPY[relation])
  const safeItems = plan?.items.filter((item) => item.kind === 'settings-namespace' && item.relation !== 'converged' && item.relation !== 'conflict' && item.relation !== 'local-only') ?? []
  const execItems = plan?.items.filter((item) => item.fileClass !== 'safe-live' && item.relation !== 'converged' && item.relation !== 'local-only' && item.relation !== 'conflict') ?? []
  const conflicts = plan?.items.filter((item) => item.relation === 'conflict') ?? []
  const execNames = execItems.map((item) => item.repoRel).join(', ') || t('none')

  return (
    <section className={css.section}>
      <h2 className={css.title}>{t('title')}</h2>
      <p className={css.intro}>{t('intro')}</p>
      {sync && (
        <div className={css.row}>
          <StateDot state={dotOf(relation, sync.phase, sync.recoveryRequired)} />
          <div className={css.rowBody}>
            <div className={css.rowName}>{t('status')}</div>
            <div className={css.statusText}>{statusLabel}</div>
            <div className={css.rowMeta}>
              {t('remote')}: {sync.remoteUrl || t('noRemote')} · {t('branch')}: {sync.branch}
              {sync.lastOperation ? ` · ${t('lastOp')}: ${sync.lastOperation.name}` : ''}
            </div>
          </div>
        </div>
      )}
      {sync?.publicRemote && (
        <p className={css.notice} role="status">{t('publicRemote')}</p>
      )}
      {sync?.recoveryRequired && (
        <p className={css.notice} role="status">{t('recoveryRequired')}</p>
      )}
      {!sync?.configured && (
        <p className={css.notice}>{t('writableNotice')}</p>
      )}
      <div className={css.actions}>
        <Button className={css.actionWide} variant="outline" size="md" icon={<IconRefreshOutline16 />} disabled={pending} onClick={check}>
          {checking ? t('checking') : t('check')}
        </Button>
        <Button className={css.actionWide} variant="primary" size="md" disabled={pending || safeItems.length === 0 || sync?.recoveryRequired} onClick={applySafe}>
          {applyingSafe ? t('applyingSettings') : t('applySettings')}
        </Button>
        <Button className={css.actionWide} variant="outline" size="md" disabled={pending || !sync?.configured || sync.recoveryRequired} onClick={push}>
          {pushing ? t('pushing') : t('push')}
        </Button>
      </div>
      <div className={css.live} aria-live="polite">
        {notice && <p className={css.savedNotice}>{notice}</p>}
        {(error || snap.error) && <p className={css.error}>{error ?? snap.error}</p>}
      </div>

      <h3 className={css.groupTitle}>{t('safeTitle')}</h3>
      <p className={css.intro}>{t('safeIntro')}</p>
      {safeItems.length === 0 ? <p className={css.rowMeta}>{t('emptySafe')}</p> : safeItems.map((item) => (
        <ItemRow key={item.id} item={item} />
      ))}

      <h3 className={css.groupTitle}>{t('conflictsTitle')}</h3>
      <p className={css.intro}>{t('conflictsIntro')}</p>
      {conflicts.length === 0 ? <p className={css.rowMeta}>{t('emptyConflicts')}</p> : conflicts.map((item) => (
        <ItemRow key={item.id} item={item} actions={(
          <>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => void run(() => api.resolve(item.id, 'keep-local' satisfies ConflictDecision))}>{t('keepLocal')}</Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => void run(() => api.resolve(item.id, 'take-remote'))}>{t('takeRemote')}</Button>
          </>
        )} />
      ))}

      <h3 className={css.groupTitle}>{t('execTitle')}</h3>
      <p className={css.intro}>{t('execIntro')}</p>
      {execItems.length === 0 ? <p className={css.rowMeta}>{t('emptyExec')}</p> : execItems.map((item) => (
        <ItemRow key={item.id} item={item} />
      ))}
      {execItems.length > 0 && (
        <div className={css.actions}>
          <Button className={css.actionWide} variant="primary" size="md" disabled={pending || sync?.recoveryRequired} onClick={() => { setAck(false); setRiskOpen(true) }}>
            {t('approveExec')}
          </Button>
        </div>
      )}
      <RiskConfirmation
        open={riskOpen}
        title={t('execRiskTitle')}
        description={t('execRiskBody', { files: execNames })}
        acknowledgeLabel={t('execAck')}
        cancelLabel={t('execCancel')}
        confirmLabel={approving ? t('applyingExec') : t('execConfirm')}
        acknowledged={ack}
        disabled={pending}
        onAcknowledgedChange={setAck}
        onCancel={() => { setRiskOpen(false); setAck(false) }}
        onConfirm={approve}
      />

      {(sync?.installRequired || sync?.restartRequired) && (
        <>
          <h3 className={css.groupTitle}>{t('followUp')}</h3>
          {sync.installRequired && <p className={css.notice}>{t('installHint', { profile: 'web' })}</p>}
          {sync.restartRequired && <p className={css.notice}>{t('restartHint')}</p>}
        </>
      )}

      <h3 className={css.groupTitle}>{t('configTitle')}</h3>
      {draft && (
        <>
          <label className={css.field}>
            <span className={css.label}>{t('remoteUrl')}</span>
            <Input value={draft.remoteUrl} onChange={(event) => setDraft({ ...draft, remoteUrl: event.target.value })} disabled={pending} />
            <p className={css.hint}>{t('remoteHint')}</p>
          </label>
          <label className={css.field}>
            <span className={css.label}>{t('branchLabel')}</span>
            <Input value={draft.branch} onChange={(event) => setDraft({ ...draft, branch: event.target.value })} disabled={pending} />
          </label>
          <label className={css.field}>
            <span className={css.label}>{t('payloadRoot')}</span>
            <select className={css.nativeControl} value={draft.payloadRoot} disabled={pending} onChange={(event) => setDraft({ ...draft, payloadRoot: event.target.value === '.' ? '.' : 'payload' })}>
              <option value="payload">{t('payloadPayload')}</option>
              <option value=".">{t('payloadDot')}</option>
            </select>
          </label>
          <label className={css.field}>
            <span className={css.label}>{t('namespaces')}</span>
            <Input value={draft.selectedNamespaces} onChange={(event) => setDraft({ ...draft, selectedNamespaces: event.target.value })} disabled={pending} />
            <p className={css.hint}>{t('namespacesHint')}</p>
          </label>
          <label className={css.checkRow}>
            <input className={css.nativeControl} type="checkbox" checked={draft.web} disabled={pending} onChange={(event) => setDraft({ ...draft, web: event.target.checked })} />
            {t('profileWeb')}
          </label>
          <label className={css.checkRow}>
            <input className={css.nativeControl} type="checkbox" checked={draft.headless} disabled={pending} onChange={(event) => setDraft({ ...draft, headless: event.target.checked })} />
            {t('profileHeadless')}
          </label>
          <label className={css.checkRow}>
            <input className={css.nativeControl} type="checkbox" checked={draft.includeAgentPresets} disabled={pending} onChange={(event) => setDraft({ ...draft, includeAgentPresets: event.target.checked })} />
            {t('includePresets')}
          </label>
          <label className={css.checkRow}>
            <input className={css.nativeControl} type="checkbox" checked={draft.includeHomePatch} disabled={pending} onChange={(event) => setDraft({ ...draft, includeHomePatch: event.target.checked })} />
            {t('includeHomePatch')}
          </label>
          <label className={css.checkRow}>
            <input className={css.nativeControl} type="checkbox" checked={draft.autoApplySafeSettings} disabled={pending} onChange={(event) => setDraft({ ...draft, autoApplySafeSettings: event.target.checked })} />
            {t('autoSafe')}
          </label>
          {sync?.publicRemote && (
            <label className={css.checkRow}>
              <input className={css.nativeControl} type="checkbox" checked={draft.publicRemoteWarningAck} disabled={pending} onChange={(event) => setDraft({ ...draft, publicRemoteWarningAck: event.target.checked })} />
              {t('ackPublic')}
            </label>
          )}
          <label className={css.field}>
            <span className={css.label}>{t('periodic')}</span>
            <Input value={draft.periodicFetchMinutes} onChange={(event) => setDraft({ ...draft, periodicFetchMinutes: event.target.value })} disabled={pending} />
          </label>
          <label className={css.field}>
            <span className={css.label}>{t('trustedHosts')}</span>
            <Input value={draft.trustedHosts} onChange={(event) => setDraft({ ...draft, trustedHosts: event.target.value })} disabled={pending} />
            <p className={css.hint}>{t('trustedHint')}</p>
          </label>
          <div className={css.actions}>
            <Button className={css.actionWide} variant="primary" size="md" disabled={pending} onClick={save}>
              {saving ? t('saving') : t('saveConfig')}
            </Button>
          </div>
        </>
      )}

      <h3 className={css.groupTitle}>{t('doctorTitle')}</h3>
      <div className={css.actions}>
        <Button className={css.actionWide} variant="outline" size="md" disabled={pending} onClick={doctor}>{t('doctor')}</Button>
        <Button className={css.actionWide} variant="outline" size="md" disabled={pending || !sync?.recoveryRequired} onClick={recover}>
          {recovering ? t('recovering') : t('recover')}
        </Button>
      </div>
      {doctorReport && (
        <ul className={css.rowMeta}>
          {doctorReport.issues.length === 0 && <li>{t('none')}</li>}
          {doctorReport.issues.map((issue) => (
            <li key={`${issue.code}:${issue.message}`}>{issue.severity}: {issue.message}</li>
          ))}
        </ul>
      )}
    </section>
  )
}

function ItemRow({ item, actions }: { item: PlanItem; actions?: ReactNode }): ReactNode {
  const [open, setOpen] = useState(false)
  const expandable = Boolean(item.preview)
  return (
    <div>
      <div className={css.row}>
        <StateDot state={item.relation === 'conflict' ? 'error' : item.relation === 'converged' ? 'done' : 'warning'} />
        <div className={css.rowBody}>
          <div className={css.rowName}>{item.id}</div>
          <div className={css.rowMeta}>{item.relation} · {item.fileClass}{item.applies ? ` · ${item.applies}` : ''}</div>
        </div>
        {actions && <div className={css.rowActions}>{actions}</div>}
      </div>
      {expandable && item.preview && (
        <DisclosureRow
          icon={null}
          title={item.preview.path}
          open={open}
          expandable
          onToggle={() => setOpen((value) => !value)}
        >
          <DiffBlock diffs={[{ path: item.preview.path, oldText: item.preview.oldText, newText: item.preview.newText }]} />
        </DisclosureRow>
      )}
    </div>
  )
}

interface DraftConfig {
  remoteUrl: string
  branch: string
  payloadRoot: 'payload' | '.'
  selectedNamespaces: string
  web: boolean
  headless: boolean
  includeAgentPresets: boolean
  includeHomePatch: boolean
  autoApplySafeSettings: boolean
  periodicFetchMinutes: string
  trustedHosts: string
  publicRemoteWarningAck: boolean
}

function fromDraft(draft: DraftConfig): Partial<SyncConfig> {
  const profiles: Array<'web' | 'headless'> = []
  if (draft.web) profiles.push('web')
  if (draft.headless) profiles.push('headless')
  return {
    remoteUrl: draft.remoteUrl.trim(),
    branch: draft.branch.trim() || 'main',
    payloadRoot: draft.payloadRoot,
    selectedNamespaces: draft.selectedNamespaces.split(',').map((item) => item.trim()).filter(Boolean),
    selectedProfiles: profiles,
    includeAgentPresets: draft.includeAgentPresets,
    includeHomePatch: draft.includeHomePatch,
    autoApplySafeSettings: draft.autoApplySafeSettings,
    periodicFetchMinutes: Number(draft.periodicFetchMinutes) || 0,
    trustedHosts: draft.trustedHosts.split(',').map((item) => item.trim()).filter(Boolean),
    publicRemoteWarningAck: draft.publicRemoteWarningAck,
  }
}
