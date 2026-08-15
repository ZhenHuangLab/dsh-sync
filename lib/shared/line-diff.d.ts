/** Line-level unified diff used by review UI and apply reconstruction. */
export type DiffKind = 'equal' | 'add' | 'del';
export interface DiffLine {
    kind: DiffKind;
    text: string;
    /** Present on change lines: positional keys, `eof-newline`, or `whole-file`. */
    key?: string;
    oldIndex?: number;
    newIndex?: number;
}
export declare const EOF_NEWLINE_KEY = "eof-newline";
export declare const WHOLE_FILE_KEY = "whole-file";
export declare function lineDiff(oldText: string | null, newText: string): DiffLine[];
export declare function changeKeys(lines: readonly DiffLine[]): string[];
export declare function reconstruct(oldText: string | null, newText: string, excluded: ReadonlySet<string>): string;
//# sourceMappingURL=line-diff.d.ts.map