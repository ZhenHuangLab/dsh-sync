import { type SyncConfig } from '../shared/types.ts';
export declare function readConfig(path: string): Promise<SyncConfig>;
export declare function writeConfig(path: string, config: SyncConfig): Promise<void>;
export declare function normalizeConfig(raw: Partial<SyncConfig>): SyncConfig;
//# sourceMappingURL=config.d.ts.map