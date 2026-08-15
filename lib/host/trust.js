import { SyncError } from "../shared/errors.js";
function header(headers, name) {
    const value = headers[name];
    return typeof value === 'string' ? value : undefined;
}
function parseAuthority(authority) {
    try {
        return new URL(`http://${authority}`);
    }
    catch {
        return undefined;
    }
}
export function isLoopbackHostname(hostname) {
    if (hostname === 'localhost' || hostname === '[::1]')
        return true;
    const parts = hostname.split('.');
    return parts.length === 4
        && parts[0] === '127'
        && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}
function canonicalAuthority(entry, entryUrl) {
    const port = entryUrl.port !== '' ? entryUrl.port : new URL(`https://${entry}`).port;
    return port === '' ? entryUrl.hostname : `${entryUrl.hostname}:${port}`;
}
function isTrustedAuthority(hostUrl, trustedHosts) {
    return trustedHosts.some((entry) => {
        const entryUrl = parseAuthority(entry);
        if (entryUrl === undefined)
            return false;
        return canonicalAuthority(entry, entryUrl) === entryUrl.hostname
            ? entryUrl.hostname === hostUrl.hostname
            : entryUrl.host === hostUrl.host;
    });
}
export function assertTrustedAuthority(entry) {
    const trimmed = entry.trim();
    if (trimmed !== entry) {
        throw new SyncError('validation', `trustedHosts entry has surrounding whitespace: ${JSON.stringify(entry)}`);
    }
    if (trimmed === '' || trimmed.includes('/') || trimmed.includes('@') || trimmed.endsWith(':')) {
        throw new SyncError('validation', `trustedHosts entry is not a bare authority: ${entry}`);
    }
    const url = parseAuthority(trimmed);
    if (url === undefined)
        throw new SyncError('validation', `trustedHosts entry is not a valid authority: ${entry}`);
    const rebuilt = url.port === '' ? url.hostname : `${url.hostname}:${url.port}`;
    if (rebuilt.toLowerCase() !== trimmed.toLowerCase()) {
        throw new SyncError('validation', `trustedHosts entry is not canonical: ${entry}`);
    }
}
export function isTrustedApiRequest(request, trustedHosts) {
    const host = header(request.headers, 'host');
    if (host === undefined)
        return false;
    const hostUrl = parseAuthority(host);
    if (hostUrl === undefined)
        return false;
    if (!isLoopbackHostname(hostUrl.hostname) && !isTrustedAuthority(hostUrl, trustedHosts))
        return false;
    if (header(request.headers, 'sec-fetch-site') === 'cross-site')
        return false;
    const origin = header(request.headers, 'origin');
    if (origin === undefined)
        return true;
    try {
        return new URL(origin).host === hostUrl.host;
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=trust.js.map