export type SyncErrorCode = 'unconfigured' | 'refused' | 'conflict' | 'secret' | 'validation' | 'lock' | 'git' | 'recovery' | 'trust' | 'bad-request' | 'not-found' | 'settings-conflict' | 'drift' | 'internal';
export declare class SyncError extends Error {
    readonly code: SyncErrorCode;
    readonly status: number;
    constructor(code: SyncErrorCode, message: string, status?: number);
}
export declare function messageOf(error: unknown): string;
//# sourceMappingURL=errors.d.ts.map