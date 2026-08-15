#!/usr/bin/env node
/**
 * Optional pre-boot / operator CLI. V1: status, doctor, recover, check.
 * Profile application before compose is a v2 launcher hook.
 */
import { SyncService } from "../host/sync-service.js";
import { messageOf } from "../shared/errors.js";
const verb = process.argv[2] ?? 'status';
const service = new SyncService();
try {
    await service.start();
    switch (verb) {
        case 'status':
            console.log(JSON.stringify(await service.status(), null, 2));
            break;
        case 'check':
            console.log(JSON.stringify(await service.check(), null, 2));
            break;
        case 'doctor':
            console.log(JSON.stringify(await service.doctor(), null, 2));
            break;
        case 'recover':
            console.log(JSON.stringify(await service.recover(), null, 2));
            break;
        default:
            console.error('usage: dsh-sync <status|check|doctor|recover>');
            process.exitCode = 2;
    }
}
catch (error) {
    console.error(messageOf(error));
    process.exitCode = 1;
}
finally {
    service.stop();
}
//# sourceMappingURL=dsh-sync.js.map