/**
 * DNS-rebinding / cross-site fence. Same contract as the /api gateway:
 * Host must be loopback or a locally configured trusted authority;
 * browser Origin/Sec-Fetch-Site must be same-origin when present.
 */
import type { IncomingHttpHeaders } from 'node:http';
interface TrustRequest {
    headers: IncomingHttpHeaders;
}
export declare function isLoopbackHostname(hostname: string): boolean;
export declare function assertTrustedAuthority(entry: string): void;
export declare function isTrustedApiRequest(request: TrustRequest, trustedHosts: readonly string[]): boolean;
export {};
//# sourceMappingURL=trust.d.ts.map