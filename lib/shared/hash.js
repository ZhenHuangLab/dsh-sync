import { createHash } from 'node:crypto';
export function sha256Text(text) {
    return createHash('sha256').update(text, 'utf8').digest('hex');
}
export function sha256Bytes(bytes) {
    return createHash('sha256').update(bytes).digest('hex');
}
export function shortId(text, n = 12) {
    return sha256Text(text).slice(0, n);
}
//# sourceMappingURL=hash.js.map