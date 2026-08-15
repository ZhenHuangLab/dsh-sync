/** Line-level unified diff used by review UI and apply reconstruction. */
const MAX_DIFF_LINES = 10_000;
const MAX_MYERS_CELLS = 2_000_000;
export const EOF_NEWLINE_KEY = 'eof-newline';
export const WHOLE_FILE_KEY = 'whole-file';
function splitLines(text) {
    if (text === '')
        return { lines: [], trailingNewline: false };
    const trailingNewline = text.endsWith('\n');
    return {
        lines: (trailingNewline ? text.slice(0, -1) : text).split('\n'),
        trailingNewline,
    };
}
export function lineDiff(oldText, newText) {
    const previous = splitLines(oldText ?? '');
    const next = splitLines(newText);
    const n = previous.lines.length;
    const m = next.lines.length;
    if (n + m > MAX_DIFF_LINES || n * m > MAX_MYERS_CELLS) {
        return [{
                kind: 'add',
                text: `⋯ ${n} → ${m} ⋯`,
                key: WHOLE_FILE_KEY,
            }];
    }
    const max = n + m;
    if (max === 0)
        return appendEofChange([], previous, next);
    const offset = max;
    const frontier = new Int32Array(2 * max + 1);
    frontier.fill(-1);
    frontier[offset + 1] = 0;
    const trace = [];
    for (let depth = 0; depth <= max; depth += 1) {
        const current = frontier.slice();
        for (let diagonal = -depth; diagonal <= depth; diagonal += 2) {
            const index = offset + diagonal;
            const fromInsert = diagonal === -depth
                || (diagonal !== depth && (frontier[index - 1] ?? -1) < (frontier[index + 1] ?? -1));
            let oldIndex = fromInsert ? (frontier[index + 1] ?? -1) : (frontier[index - 1] ?? -1) + 1;
            let newIndex = oldIndex - diagonal;
            while (oldIndex < n && newIndex < m && previous.lines[oldIndex] === next.lines[newIndex]) {
                oldIndex += 1;
                newIndex += 1;
            }
            current[index] = oldIndex;
            if (oldIndex >= n && newIndex >= m) {
                trace.push(current);
                return backtrack(trace, previous, next, offset);
            }
        }
        trace.push(current);
        frontier.set(current);
    }
    throw new Error('could not compute line diff');
}
function backtrack(trace, previous, next, offset) {
    let oldIndex = previous.lines.length;
    let newIndex = next.lines.length;
    const result = [];
    for (let depth = trace.length - 1; depth > 0; depth -= 1) {
        const prior = trace[depth - 1];
        if (!prior)
            throw new Error('invalid diff trace');
        const diagonal = oldIndex - newIndex;
        const fromInsert = diagonal === -depth
            || (diagonal !== depth && (prior[offset + diagonal - 1] ?? -1) < (prior[offset + diagonal + 1] ?? -1));
        const previousDiagonal = fromInsert ? diagonal + 1 : diagonal - 1;
        const previousOld = prior[offset + previousDiagonal] ?? -1;
        const previousNew = previousOld - previousDiagonal;
        while (oldIndex > previousOld && newIndex > previousNew) {
            oldIndex -= 1;
            newIndex -= 1;
            result.push({ kind: 'equal', text: previous.lines[oldIndex] ?? '', oldIndex, newIndex });
        }
        if (fromInsert) {
            newIndex -= 1;
            result.push({ kind: 'add', text: next.lines[newIndex] ?? '', key: `+${newIndex}`, newIndex });
        }
        else {
            oldIndex -= 1;
            result.push({ kind: 'del', text: previous.lines[oldIndex] ?? '', key: `-${oldIndex}`, oldIndex });
        }
    }
    while (oldIndex > 0 && newIndex > 0) {
        oldIndex -= 1;
        newIndex -= 1;
        result.push({ kind: 'equal', text: previous.lines[oldIndex] ?? '', oldIndex, newIndex });
    }
    while (oldIndex > 0) {
        oldIndex -= 1;
        result.push({ kind: 'del', text: previous.lines[oldIndex] ?? '', key: `-${oldIndex}`, oldIndex });
    }
    while (newIndex > 0) {
        newIndex -= 1;
        result.push({ kind: 'add', text: next.lines[newIndex] ?? '', key: `+${newIndex}`, newIndex });
    }
    result.reverse();
    return appendEofChange(result, previous, next);
}
function appendEofChange(lines, previous, next) {
    if (previous.trailingNewline !== next.trailingNewline) {
        lines.push({ kind: 'add', text: next.trailingNewline ? 'Final newline' : 'No final newline', key: EOF_NEWLINE_KEY });
    }
    return lines;
}
export function changeKeys(lines) {
    return lines.flatMap((line) => line.key === undefined ? [] : [line.key]);
}
export function reconstruct(oldText, newText, excluded) {
    const lines = lineDiff(oldText, newText);
    if (lines.some((line) => line.key === WHOLE_FILE_KEY)) {
        return excluded.has(WHOLE_FILE_KEY) ? (oldText ?? '') : newText;
    }
    const previous = splitLines(oldText ?? '');
    const next = splitLines(newText);
    const result = [];
    for (const line of lines) {
        if (line.key === EOF_NEWLINE_KEY)
            continue;
        if (line.kind === 'equal') {
            result.push(line.text);
        }
        else if (line.kind === 'del') {
            if (line.key && excluded.has(line.key))
                result.push(line.text);
        }
        else if (line.key && !excluded.has(line.key)) {
            result.push(line.text);
        }
    }
    const trailingNewline = excluded.has(EOF_NEWLINE_KEY) ? previous.trailingNewline : next.trailingNewline;
    if (result.length === 0)
        return '';
    return `${result.join('\n')}${trailingNewline ? '\n' : ''}`;
}
//# sourceMappingURL=line-diff.js.map