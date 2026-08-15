import { SyncService } from "./sync-service.js";
import { registerCommand } from "./command.js";
import { registerWebRoutes } from "./web-route.js";
export const name = 'dsh-sync';
export const inject = ['settings', 'commands'];
export { SyncService } from "./sync-service.js";
export { enumerateLogicalItems } from "./policy.js";
export { scanTargets, scanText } from "./secret-scan.js";
export { mergeSettingsUser } from "./merge.js";
export { isTrustedApiRequest } from "./trust.js";
export function apply(ctx) {
    const service = new SyncService({ ctx });
    ctx.effect(() => {
        void service.start();
        return () => service.stop();
    }, 'dsh-sync: start sidecar');
    registerCommand(ctx, service);
    ctx.inject(['webServer'], (webCtx) => {
        registerWebRoutes(webCtx, service, () => {
            const runtime = webCtx.get('webRuntime');
            return runtime?.trustedHosts ?? [];
        });
    });
}
//# sourceMappingURL=index.js.map