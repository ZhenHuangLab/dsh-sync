/**
 * Host half of @zhenhuanglab/dsh-sync.
 * Registers /sync, the sidecar engine, and (when webServer exists) the fenced HTTP API.
 */
import type { Context } from '@deepseek-ai/cordis';
export declare const name = "dsh-sync";
export declare const inject: string[];
export { SyncService } from './sync-service.ts';
export { enumerateLogicalItems } from './policy.ts';
export { scanTargets, scanText } from './secret-scan.ts';
export { mergeSettingsUser } from './merge.ts';
export { isTrustedApiRequest } from './trust.ts';
export declare function apply(ctx: Context): void;
//# sourceMappingURL=index.d.ts.map