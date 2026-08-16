import type { DeviceIdentity } from '../shared/types.ts';
import { type UserPresetFile } from './policy.ts';
export declare const FILE_MODE = 384;
export declare const DIR_MODE = 448;
export interface SidecarPaths {
    home: string;
    root: string;
    config: string;
    state: string;
    lock: string;
    journal: string;
    repo: string;
    staging: string;
    pending: string;
    backups: string;
    hooksEmpty: string;
}
export declare function resolveHome(configured?: string): string;
export declare function sidecarPaths(home: string): SidecarPaths;
export declare function joinHome(home: string, ...parts: string[]): string;
export declare function isInside(root: string, candidate: string): boolean;
export declare function ensureDir(path: string): Promise<void>;
export declare function ensureSidecar(paths: SidecarPaths): Promise<void>;
export declare function writePrivate(path: string, content: string): Promise<void>;
export declare function realpathContained(root: string, candidate: string): Promise<string>;
export declare function lstatKind(path: string): Promise<'missing' | 'file' | 'dir' | 'symlink' | 'special'>;
export declare function listUserPresetFiles(home: string, presetIds: readonly string[]): Promise<UserPresetFile[]>;
export declare function deviceIdentity(): DeviceIdentity;
export declare function processStartIdentity(): string;
//# sourceMappingURL=paths.d.ts.map