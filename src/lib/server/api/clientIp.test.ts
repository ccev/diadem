import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ config: {} as { proxy?: string }, warning: vi.fn() }));
vi.mock("@/lib/services/config/config.server", () => ({ getServerConfig: () => mocks.config }));
vi.mock("@/lib/utils/logger", () => ({ getLogger: () => ({ warning: mocks.warning }) }));

const connection = "10.0.0.1";

async function load(proxy?: string) {
	mocks.config = { proxy };
	const { getClientIp } = await import("./clientIp");
	return (headers: Record<string, string> = {}) =>
		getClientIp({
			request: new Request("https://diadem.test", { headers }),
			getClientAddress: () => connection
		});
}

beforeEach(() => {
	vi.resetModules();
	mocks.warning.mockReset();
	vi.stubEnv("ADDRESS_HEADER", undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("getClientIp", () => {
	it.each([undefined, "none"])("ignores proxy headers when proxy is %s", async (proxy) => {
		const resolve = await load(proxy);
		expect(resolve()).toBe(connection);
		expect(mocks.warning).not.toHaveBeenCalled();

		const headers = { "X-Forwarded-For": "1.1.1.1", "CF-Connecting-IP": "2.2.2.2" };
		expect(resolve(headers)).toBe(connection);
		expect(resolve(headers)).toBe(connection);
		expect(mocks.warning).toHaveBeenCalledOnce();
	});

	it.each([
		["proxy", { "X-Forwarded-For": "1.1.1.1" }],
		["cloudflare", { "X-Forwarded-For": "1.1.1.1", "CF-Connecting-IP": "2.2.2.2" }]
	])("suggests %s when proxy is not set", async (suggestion, headers) => {
		const resolve = await load();
		resolve(headers as Record<string, string>);
		expect(mocks.warning).toHaveBeenCalledExactlyOnceWith(
			expect.stringContaining(`set it to "${suggestion}"`)
		);
	});

	it("suggests cloudflare when proxy is set but Cloudflare is in front", async () => {
		const resolve = await load("proxy");
		resolve({ "X-Forwarded-For": "203.0.113.5" });
		expect(mocks.warning).not.toHaveBeenCalled();

		const headers = { "X-Forwarded-For": "203.0.113.5, 172.68.0.1", "CF-Connecting-IP": "2.2.2.2" };
		expect(resolve(headers)).toBe("172.68.0.1");
		resolve(headers);
		expect(mocks.warning).toHaveBeenCalledExactlyOnceWith(
			expect.stringContaining('set it to "cloudflare"')
		);
	});

	it.each([
		["203.0.113.5", "203.0.113.5"],
		["1.1.1.1, 203.0.113.5", "203.0.113.5"],
		["1.1.1.1,2001:db8::1", "2001:db8::1"]
	])("uses the entry added by the proxy from %s", async (header, expected) => {
		const resolve = await load("proxy");
		expect(resolve({ "X-Forwarded-For": header, "CF-Connecting-IP": "2.2.2.2" })).toBe(expected);
	});

	it("uses only CF-Connecting-IP behind cloudflare", async () => {
		const resolve = await load("cloudflare");
		expect(
			resolve({ "CF-Connecting-IP": "203.0.113.5", "X-Forwarded-For": "1.1.1.1, 172.68.0.1" })
		).toBe("203.0.113.5");
		expect(mocks.warning).not.toHaveBeenCalled();
	});

	it.each([
		["proxy", {}],
		["proxy", { "X-Forwarded-For": "203.0.113.5, unknown" }],
		["cloudflare", { "X-Forwarded-For": "203.0.113.5" }]
	])("falls back and warns once without a valid header (%s, %o)", async (proxy, headers) => {
		const resolve = await load(proxy);
		expect(resolve(headers as Record<string, string>)).toBe(connection);
		expect(resolve(headers as Record<string, string>)).toBe(connection);
		expect(mocks.warning).toHaveBeenCalledOnce();
	});

	it("leaves resolution to adapter-node when ADDRESS_HEADER is set", async () => {
		vi.stubEnv("ADDRESS_HEADER", "True-Client-IP");
		const resolve = await load("proxy");
		expect(resolve({ "X-Forwarded-For": "203.0.113.5" })).toBe(connection);
		expect(mocks.warning).not.toHaveBeenCalled();
	});

	it.each(["caddy", "toString"])("rejects the invalid value %s", async (proxy) => {
		await expect(load(proxy)).rejects.toThrow("Invalid server.proxy value");
	});
});
