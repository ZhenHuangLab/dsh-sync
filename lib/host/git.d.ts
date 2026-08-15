export interface GitContext {
    repo: string;
    hooksEmpty: string;
    identityName: string;
    identityEmail: string;
}
export interface GitResult {
    stdout: string;
    stderr: string;
}
export declare function git(ctx: GitContext, args: string[], options?: {
    allowFail?: boolean;
}): Promise<GitResult>;
export declare function repoExists(repo: string): Promise<boolean>;
export declare function ensureHygieneFiles(ctx: GitContext): Promise<void>;
export declare function configureRepo(ctx: GitContext): Promise<void>;
export declare function ensureOrigin(ctx: GitContext, remoteUrl: string, branch: string): Promise<void>;
export declare function verifyOrigin(ctx: GitContext, remoteUrl: string): Promise<void>;
export declare function isClean(ctx: GitContext): Promise<boolean>;
export declare function hasMergeHead(ctx: GitContext): Promise<boolean>;
export declare function currentHead(ctx: GitContext): Promise<string | null>;
export declare function revParse(ctx: GitContext, rev: string): Promise<string | null>;
export declare function showFile(ctx: GitContext, rev: string, path: string): Promise<string | undefined>;
export declare function listTree(ctx: GitContext, rev: string): Promise<string[]>;
export declare function fetchBranch(ctx: GitContext, remoteUrl: string, branch: string): Promise<void>;
export declare function resetHard(ctx: GitContext, rev: string): Promise<void>;
/** Reset tracked files and drop leftover capture debris. The sidecar is plugin-owned. */
export declare function resetClean(ctx: GitContext, rev: string): Promise<void>;
export declare function checkoutBranch(ctx: GitContext, branch: string): Promise<void>;
export declare function addPaths(ctx: GitContext, paths: readonly string[]): Promise<void>;
export declare function commit(ctx: GitContext, message: string): Promise<string | null>;
export declare function pushFfOnly(ctx: GitContext, remoteUrl: string, branch: string): Promise<void>;
export declare function clone(ctx: GitContext, remoteUrl: string, branch: string): Promise<void>;
//# sourceMappingURL=git.d.ts.map