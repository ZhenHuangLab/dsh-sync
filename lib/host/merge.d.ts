import type { ConflictDecision, ItemRelation } from '../shared/types.ts';
export type Json = null | boolean | number | string | Json[] | {
    [key: string]: Json;
};
export interface PathConflict {
    path: string[];
    base: unknown;
    local: unknown;
    remote: unknown;
}
export interface MapMergeResult {
    relation: ItemRelation;
    value: unknown;
    conflicts: PathConflict[];
}
export declare function classifyTriple(base: unknown, local: unknown, remote: unknown): ItemRelation;
export declare function mergeSettingsUser(base: unknown, local: unknown, remote: unknown): MapMergeResult;
export declare function applyDecision(decision: ConflictDecision, local: unknown, remote: unknown): unknown;
export declare function applyPathDecision(current: unknown, path: readonly string[], decision: ConflictDecision, local: unknown, remote: unknown): unknown;
//# sourceMappingURL=merge.d.ts.map