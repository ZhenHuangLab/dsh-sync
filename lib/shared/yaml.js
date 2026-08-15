import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { sortKeysDeep } from "./deep-equal.js";
/** Deterministic YAML: sorted keys, LF, no aliases. */
export function encodeYaml(value) {
    const sorted = sortKeysDeep(value);
    const text = stringifyYaml(sorted, {
        indent: 2,
        lineWidth: 0,
        aliasDuplicateObjects: false,
        sortMapEntries: true,
    });
    return text.endsWith('\n') ? text : `${text}\n`;
}
export function decodeYaml(text) {
    return parseYaml(text, { uniqueKeys: true, merge: false });
}
//# sourceMappingURL=yaml.js.map