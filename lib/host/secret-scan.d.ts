import type { ScanFinding } from '../shared/types.ts';
export interface ScanTarget {
    path: string;
    text: string;
}
export declare function scanText(path: string, text: string): ScanFinding[];
export declare function scanTargets(targets: readonly ScanTarget[]): ScanFinding[];
export declare function rejectHttpsUserinfo(remoteUrl: string): void;
export declare function isPublicRemoteHint(remoteUrl: string): boolean;
export declare function formatScanError(findings: readonly ScanFinding[]): string;
export declare function assertCleanScan(targets: readonly ScanTarget[]): void;
//# sourceMappingURL=secret-scan.d.ts.map