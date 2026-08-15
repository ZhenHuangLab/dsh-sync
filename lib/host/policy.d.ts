import type { FileClass, LogicalItem, PayloadRoot, SyncConfig } from '../shared/types.ts';
export declare const PRESET_ID: RegExp;
export declare const SETTINGS_NS: RegExp;
/** Defense-in-depth names written into the sidecar .gitignore. Not the policy. */
export declare const DENY_GITIGNORE: string[];
export declare const RAW_FILE_SPECS: readonly [{
    readonly id: "file:profiles/web/package.json";
    readonly repoRel: "profiles/web/package.json";
    readonly liveRel: "profiles/web/package.json";
    readonly profile: "web";
    readonly fileClass: "restart";
}, {
    readonly id: "file:profiles/web/cordis.patch.yml";
    readonly repoRel: "profiles/web/cordis.patch.yml";
    readonly liveRel: "profiles/web/cordis.patch.yml";
    readonly profile: "web";
    readonly fileClass: "executable";
}, {
    readonly id: "file:profiles/headless/package.json";
    readonly repoRel: "profiles/headless/package.json";
    readonly liveRel: "profiles/headless/package.json";
    readonly profile: "headless";
    readonly fileClass: "restart";
}, {
    readonly id: "file:profiles/headless/cordis.patch.yml";
    readonly repoRel: "profiles/headless/cordis.patch.yml";
    readonly liveRel: "profiles/headless/cordis.patch.yml";
    readonly profile: "headless";
    readonly fileClass: "executable";
}, {
    readonly id: "file:home/cordis.patch.yml";
    readonly repoRel: "home/cordis.patch.yml";
    readonly liveRel: "cordis.patch.yml";
    readonly profile: undefined;
    readonly fileClass: "executable";
}];
export declare const PRESET_FILES: readonly ["preset.yml", "agent.cordis.yml", "tool-bootstrap.mjs"];
export declare function settingsItemId(ns: string): string;
export declare function settingsRepoRel(): string;
export declare function assertSafeSegment(segment: string, label: string): void;
export declare function assertPosixRel(rel: string, label?: string): string;
export declare function payloadJoin(payloadRoot: PayloadRoot, repoRel: string): string;
export declare function rejectCaseCollisions(paths: readonly string[]): void;
export declare function isDeniedName(name: string): boolean;
export interface InventoryInput {
    config: SyncConfig;
    home: string;
    joinHome: (...parts: string[]) => string;
    userPresetIds: readonly string[];
    registeredNamespaces: ReadonlySet<string>;
}
export declare function enumerateLogicalItems(input: InventoryInput): LogicalItem[];
export declare function fileClassOf(item: LogicalItem): FileClass;
export declare function isExecutable(item: LogicalItem): boolean;
export declare function localOnlyPrefixes(config: SyncConfig, ns: string): string[];
export declare function pathIsLocalOnly(config: SyncConfig, ns: string, path: readonly string[]): boolean;
//# sourceMappingURL=policy.d.ts.map