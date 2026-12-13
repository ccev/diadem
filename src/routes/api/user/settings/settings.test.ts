import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./+server";

const { general, readSettings } = vi.hoisted(() => ({
	general: { centerOnIp: undefined as boolean | undefined },
	readSettings: vi.fn()
}));
vi.mock("@/lib/services/config/config.server", () => ({
	getClientConfig: () => ({ general })
}));
vi.mock("@/lib/server/db/internal/repository", () => ({ getUserSettings: readSettings }));

beforeEach(() => {
	general.centerOnIp = undefined;
	readSettings.mockReset();
});

function settingsResponse({
	lat = "0",
	lng = "-70.25",
	initial = true,
	loggedIn = false
}: {
	lat?: string;
	lng?: string | null;
	initial?: boolean;
	loggedIn?: boolean;
} = {}) {
	const url = new URL("https://example.com/api/user/settings" + (initial ? "?initial" : ""));
	const headers = new Headers({ "cf-iplatitude": lat });
	if (lng !== null) headers.set("cf-iplongitude", lng);
	return GET({
		request: new Request(url, { headers }),
		url,
		locals: { user: loggedIn ? { id: "visitor" } : null }
	} as Parameters<typeof GET>[0]);
}

it("returns a private starting position for a first-time guest without reading account data", async () => {
	const response = await settingsResponse();
	expect(response.status).toBe(200);
	expect(response.headers.get("Cache-Control")).toBe("private, no-store");
	expect(await response.json()).toEqual({ result: {}, initialCenter: { lat: 0, lng: -70.25 } });
	expect((await settingsResponse({ initial: false })).status).toBe(401);
	expect(readSettings).not.toHaveBeenCalled();
});

it("prefers an account's saved position and only supplies coordinates on a first visit", async () => {
	const result = { mapPosition: { center: { lat: 51, lng: 4 }, zoom: 12 } };
	readSettings.mockResolvedValueOnce(JSON.stringify(result));
	expect(await (await settingsResponse({ loggedIn: true })).json()).toEqual({ result });
	expect(readSettings).toHaveBeenCalledWith("visitor");

	readSettings.mockResolvedValue({ themeMode: "dark" });
	const first = await settingsResponse({ loggedIn: true });
	expect(await first.json()).toEqual({
		result: { themeMode: "dark" },
		initialCenter: { lat: 0, lng: -70.25 }
	});
	const returning = await settingsResponse({ loggedIn: true, initial: false });
	expect(await returning.json()).toEqual({ result: { themeMode: "dark" } });
});

it.each([
	["50", null],
	["", "0"],
	["51.6", "invalid"],
	["NaN", "6"],
	["-91", "6"],
	["31", "181"]
])("ignores an invalid coordinate pair (%s, %s)", async (lat, lng) => {
	const response = await settingsResponse({ lat, lng });
	expect(await response.json()).toEqual({ result: {} });
});

it("respects centerOnIp = false", async () => {
	general.centerOnIp = false;
	expect(await (await settingsResponse()).json()).toEqual({ result: {} });
});
