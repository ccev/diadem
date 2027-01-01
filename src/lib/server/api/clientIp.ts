import { isIP } from "node:net";

import { getServerConfig } from "@/lib/services/config/config.server";
import { getLogger } from "@/lib/utils/logger";
import type { RequestEvent } from "@sveltejs/kit";

// Carries the resolved IP to Better Auth, which can only read it from a header.
// Always overwritten before Better Auth sees the request, so clients can't set it.
export const CLIENT_IP_HEADER = "x-diadem-client-ip";

const proxyHeaders = {
	none: undefined,
	proxy: "x-forwarded-for",
	cloudflare: "cf-connecting-ip"
};

const proxy = getServerConfig().proxy ?? "none";
if (!Object.hasOwn(proxyHeaders, proxy)) {
	throw new Error(
		`Invalid server.proxy value "${proxy}". Use one of: ${Object.keys(proxyHeaders).join(", ")}`
	);
}
const proxyHeader = proxyHeaders[proxy];

const warned = new Set<string>();

function warnOnce(message: string) {
	if (warned.has(message)) return;
	warned.add(message);
	getLogger("clientip").warning(message);
}

export function getClientIp({
	request,
	getClientAddress
}: Pick<RequestEvent, "request" | "getClientAddress">): string {
	// adapter-node already resolves the address from this header, including XFF_DEPTH
	if (process.env.ADDRESS_HEADER) return getClientAddress();

	// Only a hint for the admin: clients can send this header themselves
	const hasCloudflareHeader = request.headers.has(proxyHeaders.cloudflare);

	if (!proxyHeader) {
		if (hasCloudflareHeader || request.headers.has(proxyHeaders.proxy)) {
			warnOnce(
				`Received a request with proxy headers, but server.proxy is "none". If Diadem is behind a proxy, set it to "${hasCloudflareHeader ? "cloudflare" : "proxy"}" so logged-out users don't share one rate limit.`
			);
		}
		return getClientAddress();
	}

	if (proxy === "proxy" && hasCloudflareHeader) {
		warnOnce(
			'Received a request with CF-Connecting-IP, but server.proxy is "proxy". If Diadem is behind Cloudflare, set it to "cloudflare" so logged-out users don\'t share rate limits.'
		);
	}

	// Proxies append to X-Forwarded-For, so only the last entry is not client-controlled
	const ip = request.headers.get(proxyHeader)?.split(",").at(-1)?.trim();
	if (ip && isIP(ip)) return ip;

	warnOnce(
		`server.proxy is "${proxy}", but a request had no valid ${proxyHeader} header. Using the connection address instead. Check your proxy config and that Diadem is only reachable through it.`
	);
	return getClientAddress();
}
