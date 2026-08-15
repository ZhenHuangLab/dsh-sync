/** Structural equality over JSON-compatible data. */
export function deepEqual(a, b) {
    if (Object.is(a, b))
        return true;
    if (typeof a !== typeof b)
        return false;
    if (a === null || b === null)
        return a === b;
    if (Array.isArray(a) || Array.isArray(b)) {
        if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length)
            return false;
        for (let i = 0; i < a.length; i += 1) {
            if (!deepEqual(a[i], b[i]))
                return false;
        }
        return true;
    }
    if (typeof a !== 'object' || typeof b !== 'object')
        return false;
    const ak = Object.keys(a).sort();
    const bk = Object.keys(b).sort();
    if (ak.length !== bk.length)
        return false;
    for (let i = 0; i < ak.length; i += 1) {
        const key = ak[i];
        if (key === undefined || key !== bk[i])
            return false;
        if (!deepEqual(a[key], b[key])) {
            return false;
        }
    }
    return true;
}
export function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function cloneJson(value) {
    return value === undefined ? value : JSON.parse(JSON.stringify(value));
}
export function sortKeysDeep(value) {
    if (Array.isArray(value))
        return value.map(sortKeysDeep);
    if (!isPlainObject(value))
        return value;
    const out = {};
    for (const key of Object.keys(value).sort())
        out[key] = sortKeysDeep(value[key]);
    return out;
}
//# sourceMappingURL=deep-equal.js.map