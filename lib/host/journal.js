import { readFile, rm } from 'node:fs/promises';
import { writePrivate } from "./paths.js";
export async function readJournal(path) {
    try {
        const raw = JSON.parse(await readFile(path, 'utf8'));
        if (raw.schemaVersion !== 1)
            return undefined;
        return raw;
    }
    catch (error) {
        if (error.code === 'ENOENT')
            return undefined;
        throw error;
    }
}
export async function writeJournal(path, journal) {
    await writePrivate(path, `${JSON.stringify(journal, null, 2)}\n`);
}
export async function clearJournal(path) {
    await rm(path, { force: true });
}
export function journalIncomplete(journal) {
    return journal !== undefined && journal.status !== 'DONE';
}
//# sourceMappingURL=journal.js.map