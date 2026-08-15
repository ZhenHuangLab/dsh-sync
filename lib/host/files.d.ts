export declare function readLiveText(path: string): Promise<string | undefined>;
export declare function hashLive(path: string): Promise<string | undefined>;
export declare function writeLiveAtomic(path: string, content: string, home: string): Promise<void>;
export declare function removeLive(path: string, home: string): Promise<void>;
export declare function backupFile(livePath: string, backupPath: string): Promise<boolean>;
export declare function restoreBackup(backupPath: string, livePath: string, existed: boolean, home: string): Promise<void>;
export declare function hashOptional(text: string | undefined): string | undefined;
export declare function bytesHash(text: string): string;
export declare function backupJoin(backupsRoot: string, operationId: string, logicalId: string): string;
export declare function previewPair(path: string, oldText: string | undefined, newText: string | undefined): {
    path: string;
    oldText: string | null;
    newText: string;
} | undefined;
/** Keep this plugin's own dependency + bundle row when applying a remote package.json. */
export declare function preserveSelfPackage(remoteText: string, localText: string | undefined): string;
export declare function packageDepDelta(localText: string | undefined, remoteText: string | undefined): {
    install: boolean;
    restart: boolean;
};
//# sourceMappingURL=files.d.ts.map