import type { WayfarerFortsResponse } from "@/lib/features/wayfarerForts";
import { query } from "@/lib/server/db/external/internalQuery";
import { getS2CellCenter } from "@/lib/utils/s2";
import { Features } from "@/lib/utils/features";
import { s2 } from "s2js";
import { expect, it, vi } from "vitest";
import { POST } from "./+server";

vi.mock("@/lib/server/auth/checkIfAuthed", () => ({ hasFeatureAnywhereServer: () => true }));
vi.mock("@/lib/server/db/external/internalQuery", () => ({ query: vi.fn() }));
vi.mock("@/lib/server/queryMapObjects/MapObjectQuery", () => ({
	withFortImageColumn: async (table: string, fields: string[]) => [
		...fields,
		`${table}.images AS raw_images`
	]
}));

const cellId = s2.cellid.parent(s2.cellid.fromLatLng(s2.LatLng.fromDegrees(52, 13)), 14);
const neighborId = s2.cellid.next(cellId);

function pokestop(id: string, photos: [timestamp: number, votes: number][], cell = cellId) {
	return {
		id,
		type: "p",
		...getS2CellCenter(cell),
		raw_images: JSON.stringify(
			photos.map(([timestamp, votes], index) => ({
				image_id: `${id}-${index}`,
				image_url: `https://example.com/${id}-${index}`,
				creation_timestamp_ms: timestamp,
				num_votes_niantic_wide: votes,
				num_votes_from_game: 0
			}))
		)
	};
}

it("returns cell totals and the five highest-ranked candidates per cell at low zoom", async () => {
	vi.mocked(query).mockResolvedValueOnce([
		pokestop("newer", [[250, 6]]),
		pokestop("oldest", [
			[300, 5],
			[200, 0]
		]),
		pokestop("highest-score", [[400, 8]]),
		pokestop("middle", [[100, 4]]),
		pokestop("fifth", [[100, 2]]),
		pokestop("sixth", [[100, 1]]),
		pokestop("no-photos", []),
		pokestop("neighbor", [[100, 50]], neighborId),
		{ type: "g", ...getS2CellCenter(cellId) }
	]);

	const cellKey = cellId.toString();
	const neighborKey = neighborId.toString();
	const request = new Request("http://localhost/api/wayfarer/forts", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			cellIds: [cellKey, neighborKey],
			nextGymsOnly: true
		})
	});
	const result = await POST({
		locals: { perms: { everywhere: [Features.WAYFARER_MAP], areas: [] } },
		request
	} as unknown as Parameters<typeof POST>[0]);
	const data: WayfarerFortsResponse = await result.json();

	expect(data.pokestopCounts).toEqual({ [cellKey]: 7, [neighborKey]: 1 });
	expect(data.gymCounts).toEqual({ [cellKey]: 1 });
	expect(data.forts).toEqual([]);
	expect(data.nextGyms?.[cellKey].map(({ fort, score }) => [fort.id, score])).toEqual([
		["highest-score", 9],
		["oldest", 7],
		["newer", 7],
		["middle", 5],
		["fifth", 3]
	]);
	expect(data.nextGyms?.[neighborKey].map(({ fort }) => fort.id)).toEqual(["neighbor"]);
});
