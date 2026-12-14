import { expect, it, vi } from "vitest";
import { GET } from "./+server";

vi.mock("@/lib/services/config/config.server", () => ({
	getClientConfig: () => ({ general: { centerOnIp: true } })
}));

it.each(["", "?initial"])("keeps visitor coordinates out of cacheable config%s", async (query) => {
	const request = new Request(`https://example.com/api/config${query}`, {
		headers: { "cf-iplatitude": "52", "cf-iplongitude": "6" }
	});
	const response = await GET({ request } as Parameters<typeof GET>[0]);
	expect(response.headers.get("Cache-Control")).toContain("public");
	expect(await response.json()).toEqual({ general: { centerOnIp: true } });
});
