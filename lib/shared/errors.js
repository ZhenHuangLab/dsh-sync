export class SyncError extends Error {
    code;
    status;
    constructor(code, message, status = statusOf(code)) {
        super(message);
        this.name = 'SyncError';
        this.code = code;
        this.status = status;
    }
}
function statusOf(code) {
    switch (code) {
        case 'unconfigured':
        case 'not-found':
            return 404;
        case 'trust':
            return 403;
        case 'bad-request':
        case 'validation':
        case 'secret':
        case 'conflict':
        case 'settings-conflict':
        case 'drift':
        case 'refused':
            return 409;
        case 'lock':
            return 423;
        case 'recovery':
            return 409;
        case 'git':
            return 502;
        default:
            return 500;
    }
}
export function messageOf(error) {
    if (error instanceof Error)
        return error.message;
    return String(error);
}
//# sourceMappingURL=errors.js.map