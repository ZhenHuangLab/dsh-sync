import { readFile } from 'node:fs/promises';
import { defaultState, SCHEMA_VERSION, } from "../shared/types.js";
import { writePrivate } from "./paths.js";
export async function readState(path, device, dshVersion) {
    try {
        const raw = JSON.parse(await readFile(path, 'utf8'));
        return {
            ...defaultState(device, dshVersion),
            ...raw,
            schemaVersion: SCHEMA_VERSION,
            device: raw.device ?? device,
            dshVersion: raw.dshVersion ?? dshVersion,
            itemBases: normalizeItemBases(raw.itemBases),
            resolutions: normalizeResolutions(raw.resolutions),
        };
    }
    catch (error) {
        if (error.code === 'ENOENT')
            return defaultState(device, dshVersion);
        throw error;
    }
}
export async function writeState(path, state) {
    await writePrivate(path, `${JSON.stringify(state, null, 2)}\n`);
}
function normalizeItemBases(value) {
    const out = Object.create(null);
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return out;
    for (const [id, entry] of Object.entries(value)) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry))
            continue;
        const rec = entry;
        if (rec.kind === 'raw-file' && (typeof rec.value === 'string' || rec.value === null)) {
            out[id] = { kind: 'raw-file', value: rec.value };
        }
        else if (rec.kind === 'settings-namespace') {
            out[id] = { kind: 'settings-namespace', value: rec.value ?? null };
        }
    }
    return out;
}
function normalizeResolutions(value) {
    if (!Array.isArray(value))
        return [];
    const out = [];
    for (const entry of value) {
        if (!entry || typeof entry !== 'object')
            continue;
        const rec = entry;
        if (typeof rec.id !== 'string' || rec.id === '')
            continue;
        if (rec.decision !== 'take-remote' && rec.decision !== 'keep-local')
            continue;
        out.push({
            id: rec.id,
            decision: rec.decision,
            hashBase: typeof rec.hashBase === 'string' ? rec.hashBase : undefined,
            hashLocal: typeof rec.hashLocal === 'string' ? rec.hashLocal : undefined,
            hashRemote: typeof rec.hashRemote === 'string' ? rec.hashRemote : undefined,
        });
    }
    return out;
}
//# sourceMappingURL=state.js.map