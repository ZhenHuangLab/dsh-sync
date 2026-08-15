import { messageOf } from "../shared/errors.js";
export function registerCommand(ctx, service) {
    ctx.inject(['commands'], (commandCtx) => {
        commandCtx.commands.register({
            name: 'sync',
            description: 'Git-sync DSH settings and reviewed profile files',
            input: { hint: 'status|check|diff|pull|push|doctor|recover' },
            handler: async ({ rawInput }) => {
                const verb = rawInput.trim().split(/\s+/)[0] || 'status';
                try {
                    switch (verb) {
                        case 'status': {
                            const status = await service.status();
                            return { kind: 'success', text: formatStatus(status) };
                        }
                        case 'check': {
                            const plan = await service.check();
                            return { kind: 'success', text: formatPlan(plan.items.length, plan.warnings) };
                        }
                        case 'diff': {
                            return { kind: 'success', text: await service.diffText() || 'No pending differences.' };
                        }
                        case 'pull': {
                            const plan = await service.pull();
                            return {
                                kind: 'success',
                                text: `Safe settings applied where possible. ${formatPlan(plan.items.length, plan.warnings)} Executable files stay pending until approved in Settings → Git Sync.`,
                            };
                        }
                        case 'push': {
                            await service.push();
                            return { kind: 'success', text: 'Pushed a fast-forward capture of the selected projection.' };
                        }
                        case 'doctor': {
                            const report = await service.doctor();
                            return { kind: report.ok ? 'success' : 'error', text: formatDoctor(report.issues) };
                        }
                        case 'recover': {
                            const report = await service.recover();
                            return { kind: report.ok ? 'success' : 'error', text: `Recovered.\n${formatDoctor(report.issues)}` };
                        }
                        default:
                            return { kind: 'error', text: `unknown /sync verb "${verb}" (status|check|diff|pull|push|doctor|recover)` };
                    }
                }
                catch (error) {
                    return { kind: 'error', text: messageOf(error) };
                }
            },
        });
    });
}
function formatStatus(status) {
    return [
        `Git Sync: ${status.relation} (${status.phase})`,
        status.remoteUrl ? `remote: ${status.remoteUrl}#${status.branch}` : 'remote: (unconfigured)',
        `base: ${status.baseCommit ?? 'none'}`,
        `settings pending: ${status.pendingSettings}; executable pending: ${status.pendingExecutable}; conflicts: ${status.conflictCount}`,
        status.error ? `error: ${status.error}` : '',
    ].filter(Boolean).join('\n');
}
function formatPlan(count, warnings) {
    const warn = warnings.length > 0 ? `\n${warnings.join('\n')}` : '';
    return `Plan has ${count} logical items.${warn}`;
}
function formatDoctor(issues) {
    if (issues.length === 0)
        return 'doctor: ok';
    return issues.map((issue) => `${issue.severity} ${issue.code}: ${issue.message}`).join('\n');
}
//# sourceMappingURL=command.js.map