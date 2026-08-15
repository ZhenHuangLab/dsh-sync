import { copyFile, lstat, mkdir, readFile, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { sha256Bytes, sha256Text } from "../shared/hash.js";
import { SELF_PACKAGE } from "../shared/types.js";
import { SyncError } from "../shared/errors.js";
import { DIR_MODE, FILE_MODE, isInside } from "./paths.js";
export async function readLiveText(path) {
    try {
        const info = await lstat(path);
        if (info.isSymbolicLink())
            throw new SyncError('validation', `refusing to capture symlink: ${path}`);
        if (!info.isFile())
            throw new SyncError('validation', `refusing non-file: ${path}`);
        return await readFile(path, 'utf8');
    }
    catch (error) {
        if (error.code === 'ENOENT')
            return undefined;
        throw error;
    }
}
export async function hashLive(path) {
    const text = await readLiveText(path);
    return text === undefined ? undefined : sha256Text(text);
}
export async function writeLiveAtomic(path, content, home) {
    if (!isInside(home, path))
        throw new SyncError('validation', `refusing write outside $DSH_HOME: ${path}`);
    const info = await lstat(path).catch((error) => {
        if (error.code === 'ENOENT')
            return undefined;
        throw error;
    });
    if (info?.isSymbolicLink())
        throw new SyncError('validation', `refusing to overwrite symlink: ${path}`);
    await mkdir(dirname(path), { recursive: true, mode: DIR_MODE });
    const temp = `${path}.${randomBytes(6).toString('hex')}.tmp`;
    const { writeFile } = await import('node:fs/promises');
    try {
        await writeFile(temp, content, { mode: FILE_MODE, flag: 'wx' });
        await rename(temp, path);
    }
    catch (error) {
        await rm(temp, { force: true });
        throw error;
    }
    const { realpath } = await import('node:fs/promises');
    const resolved = await realpath(path);
    if (!isInside(home, resolved)) {
        throw new SyncError('validation', `write escaped $DSH_HOME after rename: ${path}`);
    }
}
export async function removeLive(path, home) {
    if (!isInside(home, path))
        throw new SyncError('validation', `refusing delete outside $DSH_HOME: ${path}`);
    const info = await lstat(path).catch((error) => {
        if (error.code === 'ENOENT')
            return undefined;
        throw error;
    });
    if (!info)
        return;
    if (info.isSymbolicLink())
        throw new SyncError('validation', `refusing to delete symlink: ${path}`);
    if (!info.isFile())
        throw new SyncError('validation', `refusing to delete non-file: ${path}`);
    await rm(path);
}
export async function backupFile(livePath, backupPath) {
    try {
        const info = await lstat(livePath);
        if (info.isSymbolicLink())
            throw new SyncError('validation', `refusing to backup symlink: ${livePath}`);
        if (!info.isFile())
            return false;
        await mkdir(dirname(backupPath), { recursive: true, mode: DIR_MODE });
        await copyFile(livePath, backupPath);
        return true;
    }
    catch (error) {
        if (error.code === 'ENOENT')
            return false;
        throw error;
    }
}
export async function restoreBackup(backupPath, livePath, existed, home) {
    if (!existed) {
        await removeLive(livePath, home);
        return;
    }
    const text = await readFile(backupPath, 'utf8');
    await writeLiveAtomic(livePath, text, home);
}
export function hashOptional(text) {
    return text === undefined ? undefined : sha256Text(text);
}
export function bytesHash(text) {
    return sha256Bytes(Buffer.from(text, 'utf8'));
}
export function backupJoin(backupsRoot, operationId, logicalId) {
    return join(backupsRoot, operationId, logicalId.replaceAll(':', '__').replaceAll('/', '__'));
}
export function previewPair(path, oldText, newText) {
    if (oldText === newText)
        return undefined;
    return {
        path,
        oldText: oldText ?? null,
        newText: newText ?? '',
    };
}
/** Keep this plugin's own dependency + bundle row when applying a remote package.json. */
export function preserveSelfPackage(remoteText, localText) {
    try {
        const remote = JSON.parse(remoteText);
        const local = localText
            ? JSON.parse(localText)
            : undefined;
        const spec = local?.dependencies?.[SELF_PACKAGE];
        if (!spec)
            return remoteText;
        remote.dependencies = { ...remote.dependencies, [SELF_PACKAGE]: spec };
        const bundles = remote.dsh?.profile?.bundles ?? [];
        if (!bundles.includes(SELF_PACKAGE)) {
            remote.dsh = {
                ...remote.dsh,
                profile: { ...remote.dsh?.profile, bundles: [...bundles, SELF_PACKAGE] },
            };
        }
        return `${JSON.stringify(remote, null, 2)}\n`;
    }
    catch {
        return remoteText;
    }
}
export function packageDepDelta(localText, remoteText) {
    if (localText === remoteText)
        return { install: false, restart: false };
    if (localText === undefined || remoteText === undefined)
        return { install: true, restart: true };
    try {
        const local = JSON.parse(localText);
        const remote = JSON.parse(remoteText);
        const a = { ...(local.dependencies ?? {}) };
        const b = { ...(remote.dependencies ?? {}) };
        delete a[SELF_PACKAGE];
        delete b[SELF_PACKAGE];
        const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
        let changed = false;
        for (const key of keys) {
            if (a[key] !== b[key])
                changed = true;
        }
        return { install: changed, restart: changed };
    }
    catch {
        return { install: true, restart: true };
    }
}
//# sourceMappingURL=files.js.map