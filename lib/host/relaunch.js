/**
 * Profile package install and same-argv process relaunch.
 * Used after applying a live package.json so the user never has to leave the UI.
 */
import { execFile, spawn } from 'node:child_process';
import { sep } from 'node:path';
import { promisify } from 'node:util';
import { SyncError } from "../shared/errors.js";
const execFileAsync = promisify(execFile);
const INSTALL_TIMEOUT_MS = 5 * 60_000;
export function currentProfile() {
    const argv = process.argv;
    const flag = argv.indexOf('--profile');
    const named = flag >= 0 ? argv[flag + 1] : undefined;
    if (named)
        return named;
    if (argv.includes('web'))
        return 'web';
    return process.env.DSH_PROFILE;
}
export function dshExecutable() {
    const bin = process.argv[1];
    if (bin && (bin.endsWith(`${sep}dsh`) || bin.endsWith(`${sep}dsh.js`)))
        return bin;
    return 'dsh';
}
export async function installProfilePlugins(home, profile) {
    try {
        await execFileAsync(dshExecutable(), ['plugin', '--profile', profile, 'install'], {
            cwd: home,
            env: { ...process.env, DSH_HOME: home },
            timeout: INSTALL_TIMEOUT_MS,
            maxBuffer: 2 * 1024 * 1024,
        });
    }
    catch (error) {
        const err = error;
        const detail = [err.stderr, err.stdout, err.message].filter(Boolean).join('\n').trim();
        throw new SyncError('refused', `plugin install failed for profile ${profile}${detail ? `: ${detail.slice(0, 800)}` : ''}`);
    }
}
/** Detached waiter: after this PID exits, re-exec the same node + argv. */
export function scheduleProcessRelaunch(delayMs = 400) {
    // Under systemd, Restart=always is the supervisor. A detached re-exec races
    // the unit, orphans a listener on :3080, and the next start dies EADDRINUSE.
    if (process.env.INVOCATION_ID)
        return;
    const exe = process.execPath;
    const args = process.argv.slice(1);
    const waiter = [
        'const { spawn } = require("node:child_process");',
        `const parent = ${process.pid};`,
        `const deadline = Date.now() + 20000;`,
        'const tick = () => {',
        '  let alive = true;',
        '  try { process.kill(parent, 0); } catch { alive = false; }',
        '  if (alive && Date.now() < deadline) return setTimeout(tick, 150);',
        '  setTimeout(() => {',
        `    const child = spawn(${JSON.stringify(exe)}, ${JSON.stringify(args)}, {`,
        '      detached: true,',
        '      stdio: ["ignore", "inherit", "inherit"],',
        `      cwd: ${JSON.stringify(process.cwd())},`,
        '      env: process.env,',
        '    });',
        '    child.unref();',
        `  }, ${delayMs});`,
        '};',
        'setTimeout(tick, 50);',
    ].join('\n');
    const child = spawn(exe, ['-e', waiter], {
        detached: true,
        stdio: 'ignore',
        env: process.env,
        cwd: process.cwd(),
    });
    child.unref();
}
export function exitSoon(ms = 500) {
    setTimeout(() => process.exit(0), ms).unref();
}
//# sourceMappingURL=relaunch.js.map