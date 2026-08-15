/**
 * Browser half: settings.section + /sync popup decoration.
 * Talks to the plugin HTTP/SSE API. Does not bind settingsScope.
 */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-web-react'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-commands/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { GitSyncStore, refreshIfLoaded } from './store.ts'
import { SyncSection } from './SyncSection.tsx'
import { decorateSyncCommand } from './command-decoration.ts'
import { openEvents } from './api.ts'
import { NS, en, zh, type GitSyncKey } from './locales.ts'

export type { GitSyncKey }
export { SyncSection }

export const inject = ['slots', 'locale', 'commandUi', 'sessions']

export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-sync: dictionaries')
  const controller = new GitSyncStore()
  const useSnapshot = bindSnapshotSelector(controller.store)
  const t = ctx.locale.bind(NS)
  ctx.effect(() => {
    const close = openEvents(() => refreshIfLoaded(controller))
    const reset = ctx.on('connection/reset', () => refreshIfLoaded(controller))
    return () => {
      close()
      reset()
    }
  }, 'dsh-sync: sse invalidations')
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'git-sync',
    order: 20,
    label: () => t('nav'),
    locale: NS,
    inject: () => ({ controller, useSnapshot }),
  }, SyncSection))
  ctx.effect(() => decorateSyncCommand(ctx, t), 'dsh-sync: /sync decoration')
}
