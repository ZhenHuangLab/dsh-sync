import { type DeviceIdentity, type SyncState } from '../shared/types.ts';
export declare function readState(path: string, device: DeviceIdentity, dshVersion: string): Promise<SyncState>;
export declare function writeState(path: string, state: SyncState): Promise<void>;
//# sourceMappingURL=state.d.ts.map