/**
 * Host half of @zhenhuanglab/dsh-sync.
 * Registers /sync, the sidecar engine, and (when webServer exists) the fenced HTTP API.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-settings'
import type {} from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { SyncService } from './sync-service.ts'
import { registerCommand } from './command.ts'
import { registerWebRoutes } from './web-route.ts'

export const name = 'dsh-sync'
export const inject = ['settings', 'commands']

export { SyncService } from './sync-service.ts'
export { enumerateLogicalItems } from './policy.ts'
export { scanTargets, scanText } from './secret-scan.ts'
export { mergeSettingsUser } from './merge.ts'
export { isTrustedApiRequest } from './trust.ts'

export function apply(ctx: Context): void {
  const service = new SyncService({ ctx })
  ctx.effect(() => {
    void service.start()
    return () => service.stop()
  }, 'dsh-sync: start sidecar')
  registerCommand(ctx, service)
  ctx.inject(['webServer'], (webCtx) => {
    registerWebRoutes(webCtx, service, () => {
      const runtime = webCtx.get('webRuntime') as { trustedHosts?: string[] } | undefined
      return runtime?.trustedHosts ?? []
    })
  })
}
