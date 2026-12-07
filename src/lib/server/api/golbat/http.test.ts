import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as http from "./http";
import type { FortCombinedScanBody, FortScanBody, GolbatStatus, PokemonScanBody } from "./types";

vi.mock("@/lib/services/config/config.server", () => ({
	getServerConfig: () => ({
		golbat: { url: "http://golbat.test/", auth: "Bearer test", secret: "test-secret" }
	})
}));
vi.mock("@/lib/utils/logger", () => ({
	getLogger: () => ({ debug: vi.fn(), error: vi.fn() })
}));

const mockFetch = vi.fn<typeof fetch>();

const status: GolbatStatus = {
	features: { fort_in_memory: true },
	limits: { max_fort_results: 9000 }
};
const scanBody = {
	min: { latitude: 51.5, longitude: -0.2 },
	max: { latitude: 51.6, longitude: -0.1 },
	limit: 11,
	filters: []
};

beforeEach(() => {
	mockFetch.mockReset();
	vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	expect(http.golbatInFlight.count).toBe(0);
});

it("fetches Golbat status", async () => {
	mockFetch.mockResolvedValueOnce(Response.json(status));

	await expect(http.fetchGolbatStatus()).resolves.toEqual(status);
	expect(mockFetch).toHaveBeenCalledExactlyOnceWith(
		new URL("http://golbat.test/api/status"),
		expect.objectContaining({ method: "GET", body: undefined })
	);
});

describe("Golbat updated_after cutoff", () => {
	it.each([
		[2, 1],
		[1 + Number.EPSILON, 1],
		[100, 99],
		[100.01, 100],
		[100.999, 100],
		[1_700_000_000, 1_699_999_999],
		[Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER - 1]
	])("conservatively maps %s to %s", (since, expected) => {
		expect(http.getUpdatedAfter(since)).toBe(expected);
	});

	it.each([
		undefined,
		null,
		"100",
		true,
		{},
		NaN,
		Infinity,
		-Infinity,
		0,
		-1,
		-0.5,
		Number.MIN_VALUE,
		0.5,
		1,
		Number.MAX_SAFE_INTEGER + 1,
		Number.MAX_SAFE_INTEGER + 2,
		Number.MAX_VALUE
	])("omits invalid or unusable cutoff %s", (since) => {
		expect(http.getUpdatedAfter(since as number | undefined)).toBeUndefined();
	});
});

describe("Golbat updated_after serialization", () => {
	it.each([
		["getMultiplePokemon", "api/pokemon/v3/scan"],
		["scanGyms", "api/gym/scan"],
		["scanPokestops", "api/pokestop/scan"],
		["scanStations", "api/station/scan"]
	] as const)("serializes the cutoff in %s", async (scan, path) => {
		mockFetch.mockResolvedValueOnce(Response.json({}));
		const body: PokemonScanBody & FortScanBody = {
			...scanBody,
			updated_after: http.getUpdatedAfter(100)
		};

		await http[scan](body);

		expect(mockFetch).toHaveBeenCalledTimes(1);
		expect(mockFetch.mock.calls[0][0].toString()).toBe(`http://golbat.test/${path}`);
		expect(mockFetch.mock.calls[0][1]).toMatchObject({
			method: "POST",
			body: JSON.stringify({ ...scanBody, updated_after: 99 }),
			headers: {
				"Content-Type": "application/json",
				Authorization: "Bearer test",
				"X-Golbat-Secret": "test-secret"
			}
		});
	});

	it("preserves combined fort groups and nested limits", async () => {
		mockFetch.mockResolvedValueOnce(Response.json({}));
		const body: FortCombinedScanBody = {
			min: scanBody.min,
			max: scanBody.max,
			limit: 36,
			updated_after: http.getUpdatedAfter(100),
			with_incidents: true,
			gyms: { filters: [{ raid_level: [5] }], limit: 11 },
			pokestops: { filters: [{ lure_id: [501] }], limit: 12 },
			stations: { filters: [{ station_active: true }], limit: 13 }
		};

		await http.scanForts(body);

		expect(mockFetch.mock.calls[0][0].toString()).toBe("http://golbat.test/api/fort/scan");
		expect(JSON.parse(mockFetch.mock.calls[0][1]?.body as string)).toEqual({
			...body,
			updated_after: 99
		});
	});

	it("omits the cutoff for a full scan", async () => {
		mockFetch.mockResolvedValueOnce(Response.json({}));
		await http.getMultiplePokemon({ ...scanBody, updated_after: http.getUpdatedAfter() });

		expect(JSON.parse(mockFetch.mock.calls[0][1]?.body as string)).toEqual(scanBody);
	});
});

it("returns an error result without retrying a rejected scan", async () => {
	const error = { location: "body.updated_after", message: "unexpected property" };
	mockFetch.mockResolvedValueOnce(Response.json({ errors: [error] }, { status: 422 }));

	await expect(
		http.getMultiplePokemon({ ...scanBody, updated_after: 99 })
	).resolves.toBeUndefined();
	expect(mockFetch).toHaveBeenCalledTimes(1);
});

it("propagates network and response parsing errors", async () => {
	const error = new Error("Golbat unavailable");
	mockFetch.mockRejectedValueOnce(error).mockResolvedValueOnce(new Response("not JSON"));

	await expect(http.fetchGolbatStatus()).rejects.toBe(error);
	await expect(http.fetchGolbatStatus()).rejects.toBeInstanceOf(SyntaxError);
});
