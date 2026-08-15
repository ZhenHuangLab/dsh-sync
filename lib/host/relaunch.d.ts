export declare function currentProfile(): string | undefined;
export declare function dshExecutable(): string;
export declare function installProfilePlugins(home: string, profile: string): Promise<void>;
/** Detached waiter: after this PID exits, re-exec the same node + argv. */
export declare function scheduleProcessRelaunch(delayMs?: number): void;
export declare function exitSoon(ms?: number): void;
//# sourceMappingURL=relaunch.d.ts.map