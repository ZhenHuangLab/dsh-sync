import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type {} from '@deepseek-ai/dsh-client-ui-commands/client'
import type { ClientSessionContext } from '@deepseek-ai/dsh-client-ui-input-trigger/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { GitSyncKey } from './locales.ts'

export function decorateSyncCommand(ctx: ClientContext, t: TranslateNS<'settings.gitSync'>): () => void {
  const command = ctx.commandUi
  const sessions = ctx.sessions
  const sessionFor = (session: ClientSessionContext) => sessions.binding(session.sessionId)?.session
  return command.decorate({
    name: 'sync',
    available: (session) => sessionFor(session) !== undefined,
    ui: {
      kind: 'popupSelect',
      options: async () => [
        { id: 'status', label: t('rowStatus'), detail: t('rowStatusDetail'), active: true },
        { id: 'check', label: t('rowCheck'), detail: t('rowCheckDetail') },
        { id: 'pull', label: t('rowPull'), detail: t('rowPullDetail') },
        { id: 'push', label: t('rowPush'), detail: t('rowPushDetail') },
      ],
      onSelect: async (option, session) => {
        const live = sessionFor(session)
        if (!live) throw new Error('session not materialized')
        const result = await live.command(`/sync ${option.id}`)
        if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
        if (!result.value.matched) throw new Error('host offers no /sync command')
      },
    },
  })
}
