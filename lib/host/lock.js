/**
 * One in-process queue plus one cross-process lock.
 * Never deletes another apparently live lock merely because it is old.
 */
import { writeFile, readFile, rm } from 'node:fs/promises';
import { hostname } from 'node:os';
import { SyncError } from "../shared/errors.js";
import { processStartIdentity } from "./paths.js";
const RETRY_INITIAL_MS = 50;
const RETRY_MAX_MS = 400;
const DEFAULT_TIMEOUT_MS = 120_000;
export class ProcessLock {
    lockPath;
    timeoutMs;
    tail = Promise.resolve();
    constructor(lockPath, timeoutMs = DEFAULT_TIMEOUT_MS) {
        this.lockPath = lockPath;
        this.timeoutMs = timeoutMs;
    }
    enqueue(operation) {
        const run = this.tail.then(operation, operation);
        this.tail = run.then(() => undefined, () => undefined);
        return run;
    }
    async withLock(operation, options = {}) {
        return this.enqueue(() => this.hold(operation, options));
    }
    async read() {
        try {
            return JSON.parse(await readFile(this.lockPath, 'utf8'));
        }
        catch (error) {
            if (error.code === 'ENOENT')
                return undefined;
            throw error;
        }
    }
    async hold(operation, options) {
        const deadline = Date.now() + this.timeoutMs;
        let delay = RETRY_INITIAL_MS;
        const meta = {
            pid: process.pid,
            host: hostname(),
            startedAt: new Date().toISOString(),
            processStart: processStartIdentity(),
        };
        for (;;) {
            try {
                await writeFile(this.lockPath, `${JSON.stringify(meta)}\n`, { mode: 0o600, flag: 'wx' });
                break;
            }
            catch (error) {
                if (error.code !== 'EEXIST')
                    throw error;
                const existing = await this.read();
                if (existing && existing.host === hostname() && !pidAlive(existing.pid)) {
                    if (options.breakStale) {
                        await this.removeStale(existing);
                        continue;
                    }
                    throw new SyncError('lock', `stale operation lock at ${this.lockPath} (pid ${existing.pid} is not running). Run /sync doctor then /sync recover.`);
                }
                if (Date.now() >= deadline) {
                    const owner = existing ? `${existing.host} pid ${existing.pid}` : 'unknown owner';
                    throw new SyncError('lock', `timed out waiting for the operation lock (${owner})`);
                }
                await sleep(delay);
                delay = Math.min(delay * 2, RETRY_MAX_MS);
            }
        }
        try {
            return await operation();
        }
        finally {
            await rm(this.lockPath, { force: true });
        }
    }
    async removeStale(seen) {
        const current = await this.read();
        if (!current)
            return;
        if (current.host !== hostname() || !sameOwner(current, seen) || pidAlive(current.pid))
            return;
        await rm(this.lockPath, { force: true });
    }
}
function sameOwner(left, right) {
    return left.pid === right.pid && left.processStart === right.processStart;
}
export function pidAlive(pid) {
    try {
        process.kill(pid, 0);
        return true;
    }
    catch (error) {
        return error.code !== 'ESRCH';
    }
}
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
//# sourceMappingURL=lock.js.map