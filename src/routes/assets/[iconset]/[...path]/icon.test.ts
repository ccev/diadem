import { describe, expect, it, vi } from "vitest";
import { GET } from "./+server";

vi.mock("@/lib/services/config/config.server", () => ({
	getClientConfig: () => ({ uiconSets: [{ id: "DEFAULT", url: "https://icons.test/set/" }] })
}));
vi.mock("@/lib/utils/logger", () => ({
	getLogger: () => ({ info: vi.fn(), error: vi.fn() })
}));

function iconRequest(path: string, fetch: typeof globalThis.fetch) {
	return GET({
		params: { iconset: "DEFAULT", path },
		url: new URL("https://map.test/assets/DEFAULT/" + path),
		fetch
	} as Parameters<typeof GET>[0]);
}

describe("icon proxy", () => {
	it.each([
		"../other/25.png",
		"pokemon/./25.png",
		"pokemon/%2e%2e/25.png",
		"pokemon\\25.png",
		"/pokemon/25.png",
		"pokemon//25.png",
		"pokemon/25.png?foo.png",
		"pokemon/25.png#foo.png",
		"pokemon/25.svg"
	])("rejects %s without fetching", async (path) => {
		const fetch = vi.fn<typeof globalThis.fetch>();
		await expect(iconRequest(path, fetch)).rejects.toMatchObject({ status: 400 });
		expect(fetch).not.toHaveBeenCalled();
	});

	it("converts a nested raster icon without following redirects", async () => {
		const png = Buffer.from(
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
			"base64"
		);
		const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(png));
		const response = await iconRequest("reward/mega_resource/25_1.png", fetch);
		expect(fetch).toHaveBeenCalledExactlyOnceWith(
			"https://icons.test/set/reward/mega_resource/25_1.png",
			expect.objectContaining({ redirect: "error" })
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe("image/webp");
	});

	it("blocks SVG bytes even when named and served as PNG", async () => {
		const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>';
		const fetch = vi
			.fn<typeof globalThis.fetch>()
			.mockResolvedValue(new Response(svg, { headers: { "Content-Type": "image/png" } }));
		const response = await iconRequest("pokemon/25.png", fetch);
		expect(response.ok).toBe(false);
	});
});
