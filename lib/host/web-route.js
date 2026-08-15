import { API_PREFIX, REQUEST_HEADER, REQUEST_HEADER_VALUE } from "../shared/types.js";
import { SyncError, messageOf } from "../shared/errors.js";
import { isTrustedApiRequest } from "./trust.js";
import { exitSoon, scheduleProcessRelaunch } from "./relaunch.js";
const MAX_BODY = 256 * 1024;
export function registerWebRoutes(ctx, service, extraTrustedHosts) {
    if (!ctx.webServer)
        return;
    ctx.webServer.register({
        kind: 'prefix',
        path: API_PREFIX,
        handler: (req, res) => {
            void handle(req, res, service, extraTrustedHosts);
        },
    });
}
async function handle(req, res, service, extraTrustedHosts) {
    try {
        const config = await service.config();
        const runtimeHosts = extraTrustedHosts?.() ?? [];
        const trustedHosts = [...new Set([...config.trustedHosts, ...runtimeHosts])];
        if (!isTrustedApiRequest(req, trustedHosts)) {
            throw new SyncError('trust', 'request failed the loopback/same-origin trust fence');
        }
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        const path = url.pathname.slice(API_PREFIX.length) || '/';
        const method = (req.method ?? 'GET').toUpperCase();
        if (path === '/events' && method === 'GET') {
            attachSse(req, res, service);
            return;
        }
        if (method !== 'GET') {
            const marker = header(req, REQUEST_HEADER);
            if (marker !== REQUEST_HEADER_VALUE) {
                throw new SyncError('trust', `mutations require the ${REQUEST_HEADER} header`);
            }
            const type = header(req, 'content-type') ?? '';
            if (method !== 'POST' && method !== 'PUT')
                throw new SyncError('bad-request', `unsupported method ${method}`);
            if (type !== '' && !type.startsWith('application/json')) {
                throw new SyncError('bad-request', 'mutations must use application/json');
            }
        }
        if (method === 'GET' && path !== '/status' && path !== '/plan') {
            throw new SyncError('bad-request', 'GET is not a mutation transport');
        }
        const body = method === 'GET' ? undefined : await readBody(req);
        const value = await dispatch(service, method, path, body);
        writeJson(res, 200, { ok: true, value });
        if (service.takeRelaunch()) {
            scheduleProcessRelaunch();
            exitSoon();
        }
    }
    catch (error) {
        const sync = error instanceof SyncError ? error : new SyncError('internal', messageOf(error));
        writeJson(res, sync.status, { ok: false, error: { code: sync.code, message: sync.message } });
    }
}
async function dispatch(service, method, path, body) {
    if (method === 'GET' && path === '/status')
        return service.status();
    if (method === 'GET' && path === '/plan')
        return service.plan() ?? null;
    if (method === 'PUT' && path === '/config') {
        if (typeof body !== 'object' || body === null)
            throw new SyncError('bad-request', 'config body must be an object');
        return service.putConfig(body);
    }
    if (method === 'POST' && path === '/check')
        return service.check();
    if (method === 'POST' && path === '/apply-settings')
        return service.applySettings();
    if (method === 'POST' && path === '/approve-executable') {
        const ids = isRecord(body) && Array.isArray(body.ids) ? body.ids.map(String) : undefined;
        return service.approveExecutable(ids);
    }
    if (method === 'POST' && path === '/push')
        return service.push();
    if (method === 'POST' && path === '/pull')
        return service.pull();
    if (method === 'POST' && path === '/resolve') {
        if (!isRecord(body) || typeof body.id !== 'string')
            throw new SyncError('bad-request', 'resolve requires id');
        const decision = body.decision === 'take-remote' ? 'take-remote' : 'keep-local';
        const pathParts = Array.isArray(body.path) ? body.path.map(String) : undefined;
        return service.resolve(body.id, decision, pathParts);
    }
    if (method === 'POST' && path === '/doctor')
        return service.doctor();
    if (method === 'POST' && path === '/recover')
        return service.recover();
    throw new SyncError('not-found', `${method} ${path}`);
}
function attachSse(req, res, service) {
    res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
    });
    const send = (event, payload) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };
    const off = service.on(send);
    const ping = setInterval(() => res.write(': ping\n\n'), 15_000);
    ping.unref?.();
    void service.status().then((status) => send('status', status)).catch(() => undefined);
    req.on('close', () => {
        clearInterval(ping);
        off();
    });
}
async function readBody(req) {
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buffer.length;
        if (total > MAX_BODY)
            throw new SyncError('bad-request', 'request body too large');
        chunks.push(buffer);
    }
    const text = Buffer.concat(chunks).toString('utf8');
    if (text.trim() === '')
        return {};
    try {
        return JSON.parse(text);
    }
    catch {
        throw new SyncError('bad-request', 'request body is not valid JSON');
    }
}
function writeJson(res, status, body) {
    const payload = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(payload);
}
function header(req, name) {
    const value = req.headers[name];
    return typeof value === 'string' ? value : undefined;
}
function isRecord(value) {
    return typeof value === 'object' && value !== null;
}
//# sourceMappingURL=web-route.js.map