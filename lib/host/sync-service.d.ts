import type { Context } from '@deepseek-ai/cordis';
import { type ApplySelection, type ConflictDecision, type DoctorReport, type SyncConfig, type SyncPlan, type SyncState, type SyncStatus } from '../shared/types.ts';
import { type SidecarPaths } from './paths.ts';
import { ProcessLock } from './lock.ts';
export interface SyncServiceOptions {
    home?: string;
    ctx?: Context;
    dshVersion?: string;
}
export declare class SyncService {
    readonly paths: SidecarPaths;
    readonly lock: ProcessLock;
    readonly dshVersion: string;
    readonly device: import("../shared/types.ts").DeviceIdentity;
    private listeners;
    private phase;
    private lastError?;
    private cachedPlan?;
    private timer?;
    private readonly ctx?;
    /** Post-apply follow-up for this process only. Planning never sets these. */
    private followUp;
    private relaunchAfterReply;
    private relaunchScheduled;
    constructor(options?: SyncServiceOptions);
    on(listener: (event: string, payload: unknown) => void): () => void;
    private emit;
    start(): Promise<void>;
    stop(): void;
    config(): Promise<SyncConfig>;
    state(): Promise<SyncState>;
    private lockStatus;
    putConfig(patch: Partial<SyncConfig>): Promise<SyncConfig>;
    status(): Promise<SyncStatus>;
    plan(): Promise<SyncPlan | undefined>;
    check(): Promise<SyncPlan>;
    applySettings(selection?: ApplySelection): Promise<SyncPlan>;
    approveExecutable(selection: ApplySelection): Promise<SyncPlan>;
    push(): Promise<SyncPlan>;
    pull(): Promise<SyncPlan>;
    resolve(id: string, decision: ConflictDecision, path?: string[], excluded?: readonly string[]): Promise<SyncPlan>;
    private resolveRawSelection;
    doctor(): Promise<DoctorReport>;
    recover(): Promise<DoctorReport>;
    diffText(): Promise<string>;
    private autoApplySafe;
    private run;
    private assertIdleOrRecovery;
    private describe;
    private items;
    private gitCtx;
    private ensureRepo;
    private buildPlan;
    private readRepoFile;
    private patchCachedSettings;
    private assertPlanRemoteCurrent;
    private validateSelection;
    private settingsPlanForSelection;
    private applySettingsPlan;
    private recordSettingsBases;
    private recordRawBases;
    private finishApply;
    private applyRawPlan;
    takeRelaunch(): boolean;
    private installAppliedProfiles;
    private restoreJournal;
    private commitAndPush;
}
//# sourceMappingURL=sync-service.d.ts.map