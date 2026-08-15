export interface LockMeta {
    pid: number;
    host: string;
    startedAt: string;
    processStart: string;
}
export interface LockAcquireOptions {
    /**
     * Recovery-only escape hatch. Ordinary operations never delete a stale
     * lock; recover may delete it after an explicit doctor/recover request.
     */
    breakStale?: boolean;
}
export declare class ProcessLock {
    private readonly lockPath;
    private readonly timeoutMs;
    private tail;
    constructor(lockPath: string, timeoutMs?: number);
    enqueue<T>(operation: () => Promise<T>): Promise<T>;
    withLock<T>(operation: () => Promise<T>, options?: LockAcquireOptions): Promise<T>;
    read(): Promise<LockMeta | undefined>;
    private hold;
    private removeStale;
}
export declare function pidAlive(pid: number): boolean;
//# sourceMappingURL=lock.d.ts.map