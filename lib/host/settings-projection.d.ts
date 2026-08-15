/**
 * Namespace-projected settings. Never syncs the live settings.yaml as a file.
 * Uses the redacted descriptor user layer, strips local-only paths, and
 * applies via path-level mutate() so secrets stay on the machine.
 */
import type { SettingsDescriptor, SettingsPathOp as SeamOp } from '@deepseek-ai/dsh-settings';
import { type SettingsPathOp, type SyncConfig } from '../shared/types.ts';
import { mergeSettingsUser, type PathConflict } from './merge.ts';
export interface NamespaceSlice {
    user: unknown;
}
export interface SettingsDocument {
    schemaVersion: 1;
    kind: 'dsh-sync.settings';
    dshVersion: string;
    namespaces: Record<string, NamespaceSlice>;
}
export interface DescriptorView {
    ns: string;
    user: unknown;
    revision: number;
    applies: 'live' | 'restart';
    secrets: string[][];
    registered: boolean;
}
export declare function descriptorsByNs(descriptors: readonly SettingsDescriptor[]): Map<string, SettingsDescriptor>;
export declare function viewOf(desc: SettingsDescriptor | undefined, ns: string): DescriptorView;
export declare function stripProjection(config: SyncConfig, ns: string, user: unknown, secretPaths: readonly (readonly string[])[]): unknown;
export declare function unsetPath(value: unknown, path: readonly string[]): unknown;
export declare function getPath(value: unknown, path: readonly string[]): unknown;
export declare function setPath(value: unknown, path: readonly string[], nextValue: unknown): unknown;
export declare function encodeSettingsDocument(namespaces: Record<string, NamespaceSlice>, dshVersion?: string): string;
export declare function decodeSettingsDocument(text: string | undefined): SettingsDocument;
export declare function captureNamespaces(config: SyncConfig, descriptors: readonly SettingsDescriptor[], preserve?: Record<string, NamespaceSlice>): {
    document: SettingsDocument;
    pending: string[];
    views: DescriptorView[];
};
export declare function hashDocument(document: SettingsDocument): string;
export declare function mergeNamespace(config: SyncConfig, ns: string, baseUser: unknown, localUser: unknown, remoteUser: unknown, secretPaths: readonly (readonly string[])[]): {
    value: unknown;
    conflicts: PathConflict[];
    relation: ReturnType<typeof mergeSettingsUser>['relation'];
};
export declare function diffToOps(current: unknown, desired: unknown, secretPaths: readonly (readonly string[])[], localOnly: (path: readonly string[]) => boolean): SettingsPathOp[];
export declare function toSeamOps(ops: readonly SettingsPathOp[]): SeamOp[];
export declare function invertOps(current: unknown, ops: readonly SettingsPathOp[]): SettingsPathOp[];
//# sourceMappingURL=settings-projection.d.ts.map