import type { SettingsPathOp } from '../shared/types.ts';
export type JournalStatus = 'APPLYING' | 'VERIFYING' | 'RESTORING' | 'DONE';
export interface JournalFile {
    logicalId: string;
    livePath: string;
    backupPath: string;
    hashBefore: string | null;
    hashAfter?: string;
    existed: boolean;
}
export interface JournalSettings {
    ns: string;
    expectedRevision: number;
    ops: SettingsPathOp[];
    compensation: SettingsPathOp[];
}
export interface Journal {
    schemaVersion: 1;
    operationId: string;
    op: string;
    startedAt: string;
    device: string;
    status: JournalStatus;
    files: JournalFile[];
    settings: JournalSettings[];
}
export declare function readJournal(path: string): Promise<Journal | undefined>;
export declare function writeJournal(path: string, journal: Journal): Promise<void>;
export declare function clearJournal(path: string): Promise<void>;
export declare function journalIncomplete(journal: Journal | undefined): boolean;
//# sourceMappingURL=journal.d.ts.map