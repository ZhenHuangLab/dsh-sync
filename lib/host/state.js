import { readFile } from 'node:fs/promises';
import { defaultState, SCHEMA_VERSION } from "../shared/types.js";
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
//# sourceMappingURL=state.js.map