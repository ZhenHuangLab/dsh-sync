import { mkdir, readdir, realpath } from 'node:fs/promises';
import { homedir, hostname, userInfo } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write';
import { shortId } from "../shared/hash.js";
import { SIDECAR_DIR } from "../shared/types.js";
import { SyncError } from "../shared/errors.js";
export const FILE_MODE = 0o600;
export const DIR_MODE = 0o700;
export function resolveHome(configured) {
    return resolveDshHome(configured, process.env);
}
export function sidecarPaths(home) {
    const root = join(home, SIDECAR_DIR);
    return {
        home,
        root,
        config: join(root, 'config.json'),
        state: join(root, 'state.json'),
        lock: join(root, 'operation.lock'),
        journal: join(root, 'journal.json'),
        repo: join(root, 'repo'),
        staging: join(root, 'staging'),
        pending: join(root, 'pending'),
        backups: join(root, 'backups'),
        hooksEmpty: join(root, 'hooks-empty'),
    };
}
export function joinHome(home, ...parts) {
    const abs = resolve(home, ...parts);
    if (!isInside(home, abs)) {
        throw new SyncError('validation', `path escapes $DSH_HOME: ${parts.join('/')}`);
    }
    return abs;
}
export function isInside(root, candidate) {
    const rel = relative(resolve(root), resolve(candidate));
    return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}
export async function ensureDir(path) {
    await mkdir(path, { recursive: true, mode: DIR_MODE });
}
export async function ensureSidecar(paths) {
    await ensureDir(paths.root);
    await ensureDir(paths.repo);
    await ensureDir(paths.staging);
    await ensureDir(paths.pending);
    await ensureDir(paths.backups);
    await ensureDir(paths.hooksEmpty);
}
export async function writePrivate(path, content) {
    await writeFileAtomic(path, content, { mode: FILE_MODE, dirMode: DIR_MODE });
}
export async function realpathContained(root, candidate) {
    const resolved = await realpath(candidate);
    if (!isInside(root, resolved)) {
        throw new SyncError('validation', `realpath escaped allowlist root: ${candidate}`);
    }
    return resolved;
}
export async function lstatKind(path) {
    try {
        const { lstat } = await import('node:fs/promises');
        const link = await lstat(path);
        if (link.isSymbolicLink())
            return 'symlink';
        if (link.isFile())
            return 'file';
        if (link.isDirectory())
            return 'dir';
        return 'special';
    }
    catch (error) {
        if (error.code === 'ENOENT')
            return 'missing';
        throw error;
    }
}
export async function listUserPresetIds(home) {
    const root = join(home, '.agent-presets');
    try {
        const { lstat } = await import('node:fs/promises');
        const info = await lstat(root);
        if (info.isSymbolicLink()) {
            throw new SyncError('validation', 'refusing to follow a symlinked .agent-presets directory');
        }
        if (!info.isDirectory())
            return [];
        const entries = await readdir(root, { withFileTypes: true });
        const ids = [];
        for (const entry of entries) {
            if (entry.name.startsWith('.'))
                continue;
            if (entry.isSymbolicLink()) {
                throw new SyncError('validation', `refusing preset symlink: ${entry.name}`);
            }
            if (entry.isDirectory())
                ids.push(entry.name);
        }
        return ids.sort();
    }
    catch (error) {
        if (error.code === 'ENOENT')
            return [];
        throw error;
    }
}
export function deviceIdentity() {
    const host = hostname();
    let userName = 'dsh';
    try {
        userName = userInfo().username || 'dsh';
    }
    catch {
        userName = process.env.USER ?? 'dsh';
    }
    return {
        id: shortId(`${host}:${userName}:${homedir()}`),
        hostname: host,
        userName,
    };
}
export function processStartIdentity() {
    const started = Date.now() - process.uptime() * 1000;
    return `${hostname()}:${process.pid}:${Math.floor(started)}`;
}
//# sourceMappingURL=paths.js.map