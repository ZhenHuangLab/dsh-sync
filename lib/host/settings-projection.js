import { cloneJson, deepEqual, isPlainObject } from "../shared/deep-equal.js";
import { encodeYaml, decodeYaml } from "../shared/yaml.js";
import { sha256Text } from "../shared/hash.js";
import { DSH_COMPAT } from "../shared/types.js";
import { pathIsLocalOnly } from "./policy.js";
import { mergeSettingsUser } from "./merge.js";
export function descriptorsByNs(descriptors) {
    return new Map(descriptors.map((item) => [String(item.ns), item]));
}
export function viewOf(desc, ns) {
    return {
        ns,
        user: desc?.user,
        revision: desc?.revision ?? 0,
        applies: desc?.applies ?? 'live',
        secrets: (desc?.secrets ?? []).map((secret) => [...secret.path]),
        registered: desc !== undefined,
    };
}
export function stripProjection(config, ns, user, secretPaths) {
    let next = cloneJson(user);
    for (const path of secretPaths)
        next = unsetPath(next, path);
    next = stripLocalOnly(config, ns, next);
    return next === undefined ? undefined : next;
}
function stripLocalOnly(config, ns, value, path = []) {
    if (pathIsLocalOnly(config, ns, path) && path.length > 0)
        return undefined;
    if (!isPlainObject(value))
        return value;
    const out = {};
    for (const [key, child] of Object.entries(value)) {
        const kept = stripLocalOnly(config, ns, child, [...path, key]);
        if (kept !== undefined || (isPlainObject(child) && kept === undefined && !pathIsLocalOnly(config, ns, [...path, key]))) {
            if (!(isPlainObject(child) && kept === undefined && pathIsLocalOnly(config, ns, [...path, key]))) {
                if (kept !== undefined)
                    out[key] = kept;
            }
        }
    }
    return out;
}
export function unsetPath(value, path) {
    if (path.length === 0)
        return undefined;
    if (!isPlainObject(value))
        return value;
    const [head, ...rest] = path;
    if (head === undefined || !Object.hasOwn(value, head))
        return value;
    const next = { ...value };
    if (rest.length === 0) {
        delete next[head];
        return next;
    }
    next[head] = unsetPath(next[head], rest);
    return next;
}
export function getPath(value, path) {
    let current = value;
    for (const key of path) {
        if (!isPlainObject(current) || !Object.hasOwn(current, key))
            return undefined;
        current = current[key];
    }
    return current;
}
export function setPath(value, path, nextValue) {
    if (path.length === 0)
        return nextValue;
    const [head, ...rest] = path;
    if (head === undefined)
        return nextValue;
    const record = isPlainObject(value) ? { ...value } : {};
    record[head] = rest.length === 0 ? nextValue : setPath(record[head], rest, nextValue);
    return record;
}
export function encodeSettingsDocument(namespaces, dshVersion = DSH_COMPAT) {
    const doc = {
        schemaVersion: 1,
        kind: 'dsh-sync.settings',
        dshVersion,
        namespaces,
    };
    return encodeYaml(doc);
}
export function decodeSettingsDocument(text) {
    if (text === undefined || text.trim() === '') {
        return { schemaVersion: 1, kind: 'dsh-sync.settings', dshVersion: DSH_COMPAT, namespaces: {} };
    }
    const parsed = decodeYaml(text);
    if (!isPlainObject(parsed) || parsed.kind !== 'dsh-sync.settings') {
        return { schemaVersion: 1, kind: 'dsh-sync.settings', dshVersion: DSH_COMPAT, namespaces: {} };
    }
    const namespaces = isPlainObject(parsed.namespaces) ? parsed.namespaces : {};
    return {
        schemaVersion: 1,
        kind: 'dsh-sync.settings',
        dshVersion: typeof parsed.dshVersion === 'string' ? parsed.dshVersion : DSH_COMPAT,
        namespaces,
    };
}
export function captureNamespaces(config, descriptors, preserve = {}) {
    const byNs = descriptorsByNs(descriptors);
    const namespaces = {};
    const pending = [];
    const views = [];
    for (const ns of config.selectedNamespaces) {
        const desc = byNs.get(ns);
        const view = viewOf(desc, ns);
        views.push(view);
        if (!view.registered) {
            pending.push(ns);
            // Keep the repo slice so a push from a machine missing that plugin cannot delete it.
            if (preserve[ns])
                namespaces[ns] = cloneJson(preserve[ns]);
            continue;
        }
        namespaces[ns] = {
            user: stripProjection(config, ns, view.user, view.secrets),
        };
    }
    return {
        document: { schemaVersion: 1, kind: 'dsh-sync.settings', dshVersion: DSH_COMPAT, namespaces },
        pending,
        views,
    };
}
export function hashDocument(document) {
    return sha256Text(encodeSettingsDocument(document.namespaces, document.dshVersion));
}
export function mergeNamespace(config, ns, baseUser, localUser, remoteUser, secretPaths) {
    const base = stripProjection(config, ns, baseUser, secretPaths);
    const local = stripProjection(config, ns, localUser, secretPaths);
    const remote = stripProjection(config, ns, remoteUser, secretPaths);
    const merged = mergeSettingsUser(base, local, remote);
    return { value: merged.value, conflicts: merged.conflicts, relation: merged.relation };
}
export function diffToOps(current, desired, secretPaths, localOnly) {
    const ops = [];
    walkDiff(current, desired, [], secretPaths, localOnly, ops);
    return ops;
}
function walkDiff(current, desired, path, secretPaths, localOnly, ops) {
    if (isSecret(path, secretPaths) || localOnly(path))
        return;
    if (deepEqual(current, desired))
        return;
    const currentObj = isPlainObject(current);
    const desiredObj = isPlainObject(desired);
    if (currentObj && desiredObj) {
        const keys = new Set([...Object.keys(current), ...Object.keys(desired)]);
        for (const key of keys) {
            const hasC = Object.hasOwn(current, key);
            const hasD = Object.hasOwn(desired, key);
            walkDiff(hasC ? current[key] : undefined, hasD ? desired[key] : undefined, [...path, key], secretPaths, localOnly, ops);
        }
        return;
    }
    if (desired === undefined) {
        if (current !== undefined)
            ops.push({ op: 'unset', path });
        return;
    }
    ops.push({ op: 'set', path, value: cloneJson(desired) });
}
function isSecret(path, secrets) {
    return secrets.some((secret) => secret.length === path.length && secret.every((part, i) => part === path[i]));
}
export function toSeamOps(ops) {
    return ops.map((op) => op.op === 'unset'
        ? { op: 'unset', path: op.path }
        : { op: 'set', path: op.path, value: op.value });
}
export function invertOps(current, ops) {
    const compensation = [];
    for (const op of ops) {
        const prior = getPath(current, op.path);
        if (prior === undefined)
            compensation.push({ op: 'unset', path: op.path });
        else
            compensation.push({ op: 'set', path: op.path, value: cloneJson(prior) });
    }
    return compensation.reverse();
}
//# sourceMappingURL=settings-projection.js.map