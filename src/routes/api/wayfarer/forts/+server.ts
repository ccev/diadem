import {
	rankWayfarerGymCandidates,
	type FortData,
	type WayfarerFortsRequest,
	type WayfarerFortsResponse
} from "@/lib/features/wayfarerForts";
import { buildSpatialFilter } from "@/lib/server/api/spatialFilter";
import { readRequestBody } from "@/lib/server/api/requestBody";
import { respond } from "@/lib/server/api/respond";
import { hasFeatureAnywhereServer } from "@/lib/server/auth/checkIfAuthed";
import { query } from "@/lib/server/db/external/internalQuery";
import { prepareFortImages } from "@/lib/server/queryMapObjects/fortApiMapping";
import { withFortImageColumn } from "@/lib/server/queryMapObjects/MapObjectQuery";
import { checkFeatureInBounds } from "@/lib/services/user/checkPerm";
import { Features } from "@/lib/utils/features";
import { getLogger } from "@/lib/utils/logger";
import { getS2CellId } from "@/lib/utils/s2";
import { error } from "@sveltejs/kit";
import { geojson, s2 } from "s2js";
import type { Polygon } from "geojson";

const log = getLogger("wayfarerforts");
const MAX_CELLS_FORTS = 400;
const MAX_CELLS_WITHOUT_FULL_FORTS = 7000;
const FORT_TABLES = [
	{ table: "pokestop", type: "p" },
	{ table: "gym", type: "g" }
] as const;
const COUNT_FIELDS = ["lat", "lon"];
const MISSING_IMAGE_COLUMN = "NULL AS raw_images";
const FORT_FIELDS = [
	"id",
	"lat",
	"lon",
	"name",
	"url",
	"description",
	"partner_id",
	"sponsor_id",
	"updated",
	"last_modified_timestamp",
	"first_seen_timestamp"
];

// Candidate requests only need gyms for the counts. Match the Pokéstop column order for the UNION.
const GYM_COUNT_FIELDS = [
	...FORT_FIELDS.map((field) => (COUNT_FIELDS.includes(field) ? field : `NULL AS ${field}`)),
	MISSING_IMAGE_COLUMN
];

export async function POST({ request, locals }) {
	if (!hasFeatureAnywhereServer(locals.perms, Features.WAYFARER_MAP, locals.user)) error(401);

	let body: WayfarerFortsRequest;
	try {
		body = await readRequestBody(request);
	} catch {
		error(400, "Invalid request body");
	}

	if (!body || !Array.isArray(body.cellIds)) {
		error(400, "cellIds must be an array");
	}

	const countsOnly = !!body.countsOnly;
	const nextGymsOnly = !countsOnly && body.nextGymsOnly === true;
	const maxCells = countsOnly || nextGymsOnly ? MAX_CELLS_WITHOUT_FULL_FORTS : MAX_CELLS_FORTS;
	const rawCellIds = body.cellIds.slice(0, maxCells);

	if (rawCellIds.length === 0) {
		return respond(request, {
			pokestopCounts: {},
			gymCounts: {},
			forts: []
		} satisfies WayfarerFortsResponse);
	}

	let minLat = 90;
	let maxLat = -90;
	let minLon = 180;
	let maxLon = -180;

	const requestedCellIds = new Set<string>();
	for (const cellIdStr of rawCellIds) {
		if (typeof cellIdStr !== "string" || !/^\d+$/.test(cellIdStr)) {
			error(400, "cellIds must be numeric strings");
		}
		const cell = s2.Cell.fromCellID(BigInt(cellIdStr));
		requestedCellIds.add(cellIdStr);
		const polygon = geojson.toGeoJSON(cell) as Polygon;
		for (const ring of polygon.coordinates) {
			for (const [lon, lat] of ring) {
				if (lat < minLat) minLat = lat;
				if (lat > maxLat) maxLat = lat;
				if (lon < minLon) minLon = lon;
				if (lon > maxLon) maxLon = lon;
			}
		}
	}

	const bounds = { minLat, maxLat, minLon, maxLon };

	// Governed solely by the `wayfarer_map` feature; pokestop/gym grants don't affect it.
	const permitted = checkFeatureInBounds(locals.perms, Features.WAYFARER_MAP, bounds);
	if (!permitted) error(401);

	try {
		const spatial = buildSpatialFilter(permitted.polygon ?? null, permitted.bounds);
		const selects = await Promise.all(
			FORT_TABLES.map(async ({ table, type }) => {
				let fields = COUNT_FIELDS;
				if (nextGymsOnly && table === "gym") {
					fields = GYM_COUNT_FIELDS;
				} else if (!countsOnly) {
					// Keep both sides of the UNION aligned if only one table has photos.
					fields = await withFortImageColumn(table, FORT_FIELDS, MISSING_IMAGE_COLUMN);
				}

				return `(
					SELECT '${type}' AS type, ${fields.join(", ")}
					FROM ${table}
					WHERE ${spatial.sql} AND deleted = 0
				)`;
			})
		);
		const sql = selects.join(" UNION ALL ");
		const values = FORT_TABLES.flatMap(() => spatial.values);
		const result = await query<(FortData & { raw_images?: string | null })[]>(sql, values);

		const pokestopCounts: Record<string, number> = {};
		const gymCounts: Record<string, number> = {};
		const forts: FortData[] = [];
		const candidateFortsByCell: Record<string, FortData[]> = {};

		for (const fort of result) {
			const cellId = getS2CellId(fort, 14).toString();
			if (!requestedCellIds.has(cellId)) continue;

			const isGym = fort.type === "g";
			const counts = isGym ? gymCounts : pokestopCounts;
			counts[cellId] = (counts[cellId] ?? 0) + 1;
			if (countsOnly || (nextGymsOnly && isGym)) continue;

			prepareFortImages(fort);
			if (!nextGymsOnly) {
				forts.push(fort);
				continue;
			}
			if (!fort.images?.length) continue;

			(candidateFortsByCell[cellId] ??= []).push(fort);
		}

		let nextGyms: WayfarerFortsResponse["nextGyms"];
		if (nextGymsOnly) {
			nextGyms = {};
			for (const [cellId, cellForts] of Object.entries(candidateFortsByCell)) {
				nextGyms[cellId] = rankWayfarerGymCandidates(cellForts);
			}
		}

		log.info(
			"Serving wayfarer data: %d cells, %d forts (countsOnly=%s, nextGymsOnly=%s)",
			Object.keys(pokestopCounts).length + Object.keys(gymCounts).length,
			forts.length,
			countsOnly,
			nextGymsOnly
		);

		return respond(request, {
			pokestopCounts,
			gymCounts,
			forts,
			nextGyms
		} satisfies WayfarerFortsResponse);
	} catch (e) {
		log.error("Error while querying wayfarer forts", e);
		error(500);
	}
}
