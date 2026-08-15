/** Structural equality over JSON-compatible data. */
export declare function deepEqual(a: unknown, b: unknown): boolean;
export declare function isPlainObject(value: unknown): value is Record<string, unknown>;
export declare function cloneJson<T>(value: T): T;
export declare function sortKeysDeep(value: unknown): unknown;
//# sourceMappingURL=deep-equal.d.ts.map