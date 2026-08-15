export interface LockMeta {
    pid: number;
    host: string;
    startedAt: string;
    processStart: string;
}
export declare class ProcessLock {
    private readonly lockPath;
    private readonly timeoutMs;
    private tail;
    constructor(lockPath: string, timeoutMs?: number);
    enqueue<T>(operation: () => Promise<T>): Promise<T>;
    withLock<T>(operation: () => Promise<T>): Promise<T>;
    read(): Promise<LockMeta | undefined>;
    private hold;
}
export declare function pidAlive(pid: number): boolean;
//# sourceMappingURL=lock.d.ts.map