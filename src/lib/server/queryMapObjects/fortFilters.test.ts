import { shouldDisplayContest } from "@/lib/features/filterLogic/pokestop";
import { shouldDisplayStation } from "@/lib/features/filterLogic/station";
import type { FilterPokestop, FilterStation } from "@/lib/features/filters/filters";
import type { BaseFilterset } from "@/lib/features/filters/filtersets";
import { query, queryJoined } from "@/lib/server/db/external/internalQuery";
import { GymQuery } from "@/lib/server/queryMapObjects/queryGym";
import { PokestopQuery } from "@/lib/server/queryMapObjects/queryPokestop";
import { StationQuery } from "@/lib/server/queryMapObjects/queryStation";
import { FeaturePermissionContext, type PermittedPolygon } from "@/lib/services/user/checkPerm";
import type { MinMapObject } from "@/lib/mapObjects/mapObjectTypes";
import type { ContestFocusPokemon, PokestopData } from "@/lib/types/mapObjectData/pokestop";
import type { StationData } from "@/lib/types/mapObjectData/station";
import { getDefaultPokestopFilter } from "@/lib/utils/pokestopUtils";
import { Features } from "@/lib/utils/features";
import { getDefaultStationFilter, hasMaxBattle, isMaxBattleActive } from "@/lib/utils/stationUtils";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/features/activeSearch.svelte", () => ({}));
vi.mock("@/lib/features/masterStats.svelte", () => ({}));
vi.mock("@/lib/mapObjects/currentSelectedState.svelte", () => ({
	isCurrentSelectedOverwrite: () => false
}));
vi.mock("@/lib/services/userSettings.svelte", () => ({
	defaultFilter: (enabled = false) => ({ enabled, filters: [] })
}));
vi.mock("@/lib/services/ingameLocale", () => ({}));
vi.mock("@/lib/services/uicons.svelte", () => ({}));
vi.mock("@/lib/services/masterfile", () => ({
	getMasterPokemon: () => ({ defaultFormId: 61 })
}));
vi.mock("@/lib/utils/currentTimestamp", () => ({ currentTimestamp: () => 100 }));
vi.mock("@/lib/server/api/rateLimit", () => ({ requestLimits: { pokestop: 100 } }));
vi.mock("@/lib/server/db/external/internalQuery", () => ({
	query: vi.fn().mockResolvedValue([{ table_name: "gym" }]),
	queryJoined: vi.fn().mockResolvedValue([])
}));
vi.mock("$lib/features/masterStats.svelte", () => ({}));
vi.mock("$lib/server/queryMapObjects/invasionRewards", () => ({}));

const filterset: BaseFilterset = {
	id: "test",
	title: { message: "test" },
	enabled: true,
	icon: { isUserSelected: false }
};
const showcase: Partial<PokestopData> = {
	mapId: "pokestop-test",
	showcase_expiry: 200,
	showcase_ranking_standard: 0,
	contest_focus: { pokemon_form: 0, pokemon_id: 25, type: "pokemon" }
};
const station: Partial<StationData> = {
	mapId: "station-test",
	is_inactive: 0,
	is_battle_available: 1,
	start_time: 150,
	end_time: 200,
	battle_pokemon_id: 809,
	battle_pokemon_form: 0,
	battle_pokemon_bread_mode: 2
};

class TestPokestopQuery extends PokestopQuery {
	override getFilterWhere(filter: FilterPokestop | undefined) {
		return super.getFilterWhere(filter);
	}
}

describe("restricted pokestop SQL", () => {
	it.each([undefined, 100])(
		"preserves both spatial predicates and parameter order with since=%s",
		async (since) => {
			vi.mocked(queryJoined).mockClear();
			const bounds = { minLat: 53, maxLat: 54, minLon: 10, maxLon: 11 };
			const polygon: PermittedPolygon = {
				type: "Feature",
				properties: {},
				geometry: {
					type: "Polygon",
					coordinates: [
						[
							[10, 53],
							[11, 53],
							[11, 54],
							[10, 54],
							[10, 53]
						]
					]
				}
			};

			await new PokestopQuery().query(bounds, undefined, polygon, since, 25);

			expect(queryJoined).toHaveBeenCalledOnce();
			const [sql, values] = vi.mocked(queryJoined).mock.calls[0];
			const whereSql =
				" WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? AND ST_Contains(ST_GeomFromGeoJSON(?), Point(pokestop.lon, pokestop.lat)) AND deleted = 0" +
				(since === undefined ? "" : " AND pokestop.updated > ?");
			const spatialValues = [53, 54, 10, 11, JSON.stringify(polygon.geometry)];
			if (since !== undefined) spatialValues.push(since);

			expect(sql).toContain("SELECT DISTINCT pokestop.id AS id");
			expect(sql).toContain("LIMIT 26");
			expect(sql).not.toContain("pokestop.images");
			expect(sql.split(whereSql)).toHaveLength(3);
			expect(values).toEqual([...spatialValues, ...spatialValues]);
		}
	);
});

it("selects and decodes the gym gallery when its SQL column is available", async () => {
	const images = [
		{
			image_id: "gym-photo",
			image_url: "https://example.com/photo",
			creation_timestamp_ms: 1_700_000_000_000,
			num_votes_from_game: 2,
			num_votes_niantic_wide: 5
		}
	];
	const row = { id: "gym", lat: 1, lon: 2, raw_images: JSON.stringify(images) };
	const sql = vi.mocked(query);
	await sql.withImplementation(
		async (statement) =>
			statement.includes("information_schema.COLUMNS") ? [{ table_name: "gym" }] : [row],
		async () => {
			const gym = await new GymQuery().getSingle(row.id);
			expect(sql).toHaveBeenLastCalledWith(expect.stringContaining("gym.images AS raw_images"), [
				row.id
			]);
			expect(gym?.images).toEqual(images);
			expect(gym).not.toHaveProperty("raw_images");
		}
	);
});

class TestStationQuery extends StationQuery {
	override getFilterWhere(filter: FilterStation | undefined) {
		return super.getFilterWhere(filter);
	}
}

describe("showcase filters", () => {
	it.each<ContestFocusPokemon>([
		{ type: "pokemon", pokemon_id: 25 },
		{ type: "pokemon", pokemon_id: 25, pokemon_form: 0 },
		{ type: "pokemon", pokemon_id: 25, pokemon_form: 61 }
	])("matches reordered focus fields and normalizes omitted/default forms (%j)", (focus) => {
		const filter = getDefaultPokestopFilter();
		filter.enabled = true;
		filter.contest.enabled = true;
		filter.contest.filters = [{ ...filterset, rankingStandard: 0, focus }];

		expect(shouldDisplayContest(showcase, filter)).toBe(true);
	});

	it("ORs enabled filters while requiring both ranking and focus to match", () => {
		const filter = getDefaultPokestopFilter();
		filter.enabled = true;
		filter.contest.enabled = true;
		filter.contest.filters = [
			{ ...filterset, rankingStandard: 1, focus: { type: "pokemon", pokemon_id: 25 } },
			{ ...filterset, rankingStandard: 0, focus: { type: "pokemon", pokemon_id: 133 } },
			{
				...filterset,
				enabled: false,
				rankingStandard: 0,
				focus: { type: "pokemon", pokemon_id: 25 }
			}
		];

		expect(shouldDisplayContest(showcase, filter)).toBe(false);
		filter.contest.filters[2].enabled = true;
		expect(shouldDisplayContest(showcase, filter)).toBe(true);
		filter.contest.enabled = false;
		expect(shouldDisplayContest(showcase, filter)).toBe(false);
	});

	it("compares the full buddy focus, not just its type", () => {
		const filter = getDefaultPokestopFilter();
		filter.enabled = true;
		filter.contest.enabled = true;
		filter.contest.filters = [
			{ ...filterset, rankingStandard: 0, focus: { type: "buddy", min_level: 2 } }
		];

		expect(
			shouldDisplayContest({ ...showcase, contest_focus: { min_level: 2, type: "buddy" } }, filter)
		).toBe(true);
		expect(
			shouldDisplayContest({ ...showcase, contest_focus: { min_level: 3, type: "buddy" } }, filter)
		).toBe(false);
	});

	it("uses scalar SQL predicates and expiry, leaving forms and structured focus for local matching", () => {
		const filter = getDefaultPokestopFilter();
		filter.enabled = true;
		filter.contest.enabled = true;
		filter.contest.filters = [
			{
				...filterset,
				rankingStandard: 0,
				focus: { type: "pokemon", pokemon_id: 25, pokemon_form: 61 }
			},
			{
				...filterset,
				rankingStandard: 1,
				focus: { type: "type", pokemon_type_1: 13, pokemon_type_2: 4 }
			},
			{ ...filterset, rankingStandard: 4, focus: { type: "buddy", min_level: 2 } },
			{
				...filterset,
				enabled: false,
				rankingStandard: 0,
				focus: { type: "pokemon", pokemon_id: 133 }
			}
		];

		const { sql, values } = new TestPokestopQuery().getFilterWhere(filter);

		expect(sql).toContain("incident.expiration > UNIX_TIMESTAMP()");
		expect(sql).toContain("incident.display_type = ?");
		expect(sql).toContain("pokestop.showcase_expiry > UNIX_TIMESTAMP()");
		expect(sql).toContain(
			"(pokestop.showcase_ranking_standard = ? AND pokestop.showcase_pokemon_id = ?) OR (pokestop.showcase_ranking_standard = ? AND pokestop.showcase_pokemon_type_id = ?) OR (pokestop.showcase_ranking_standard = ?)"
		);
		expect(sql).not.toMatch(/showcase_focus|showcase_pokemon_form_id|JSON/i);
		expect(values).toEqual([9, 0, 25, 1, 13, 4]);
	});
});

describe("station filters", () => {
	it("shows a matching future boss unless the enabled filter requires isActive", () => {
		const filter = getDefaultStationFilter();
		filter.enabled = true;
		filter.maxBattle.enabled = true;
		filter.maxBattle.filters = [
			{ ...filterset, bosses: [{ pokemon_id: 809, form: 0, bread_mode: 2 }] },
			{ ...filterset, enabled: false, isActive: true }
		];

		expect(shouldDisplayStation(station, filter)).toBe(true);
		filter.maxBattle.filters[0].isActive = true;
		expect(shouldDisplayStation(station, filter)).toBe(false);
		expect(shouldDisplayStation({ ...station, start_time: 99 }, filter)).toBe(true);
	});

	it.each([
		{ is_inactive: 1 },
		{ is_battle_available: 0 },
		{ is_inactive: 1, is_battle_available: 0 },
		{ start_time: 150 }
	])("shows unexpired inactive battles without marking them active (%j)", (overrides) => {
		const filter = getDefaultStationFilter();
		filter.enabled = true;
		filter.maxBattle.enabled = true;
		const inactive = { ...station, start_time: 99, ...overrides };

		expect(shouldDisplayStation(inactive, filter)).toBe(true);
		expect(hasMaxBattle(inactive)).toBe(true);
		expect(isMaxBattleActive(inactive)).toBe(false);
		filter.maxBattle.filters = [{ ...filterset, isActive: true }];
		expect(shouldDisplayStation(inactive, filter)).toBe(false);
	});

	it("hides expired and missing battles without filtersets", () => {
		const filter = getDefaultStationFilter();
		filter.enabled = true;
		filter.maxBattle.enabled = true;

		expect(shouldDisplayStation(station, filter)).toBe(true);
		expect(shouldDisplayStation({ ...station, end_time: 100 }, filter)).toBe(false);
		expect(shouldDisplayStation({ ...station, end_time: 99 }, filter)).toBe(false);
		expect(shouldDisplayStation({ ...station, end_time: undefined }, filter)).toBe(false);
		expect(shouldDisplayStation({ ...station, battle_pokemon_id: 0 }, filter)).toBe(false);
		expect(shouldDisplayStation({ ...station, battle_pokemon_id: undefined }, filter)).toBe(false);
	});

	it("keeps toggle, boss and Gmax filters effective for inactive battles", () => {
		const filter = getDefaultStationFilter();
		filter.enabled = true;
		filter.maxBattle.enabled = true;
		const inactive = { ...station, is_inactive: 1, is_battle_available: 0 };
		filter.maxBattle.filters = [
			{ ...filterset, bosses: [{ pokemon_id: 809, form: 0, bread_mode: 2 }] }
		];
		expect(shouldDisplayStation(inactive, filter)).toBe(true);
		expect(shouldDisplayStation({ ...inactive, battle_pokemon_id: 25 }, filter)).toBe(false);
		filter.maxBattle.filters = [{ ...filterset, hasGmax: true }];
		expect(shouldDisplayStation(inactive, filter)).toBe(false);
		expect(shouldDisplayStation({ ...inactive, total_stationed_gmax: 1 }, filter)).toBe(true);
		filter.maxBattle.enabled = false;
		expect(shouldDisplayStation(inactive, filter)).toBe(false);
		filter.stationPlain.enabled = true;
		expect(shouldDisplayStation(inactive, filter)).toBe(true);
		filter.enabled = false;
		expect(shouldDisplayStation(inactive, filter)).toBe(false);
	});

	it("queries unexpired bosses without requiring activity or availability", () => {
		const filter = getDefaultStationFilter();
		filter.enabled = true;
		filter.maxBattle.enabled = true;
		const query = new TestStationQuery();
		expect(query.getFilterWhere(filter)).toEqual({
			sql: "battle_pokemon_id > 0 AND end_time > UNIX_TIMESTAMP()",
			values: []
		});
		filter.maxBattle.filters = [
			{ ...filterset, bosses: [{ pokemon_id: 809, form: 0, bread_mode: 2 }] }
		];
		const result = query.getFilterWhere(filter);
		expect(result.sql).toContain("battle_pokemon_id > 0 AND end_time > UNIX_TIMESTAMP()");
		expect(result.sql).not.toMatch(/is_inactive|is_battle_available/);
		expect(result.values).toEqual([809, 2]);
		filter.maxBattle.filters = [{ ...filterset, isActive: true }];
		expect(query.getFilterWhere(filter).sql).toContain(
			"is_inactive = false AND is_battle_available = true AND start_time < UNIX_TIMESTAMP()"
		);
		filter.maxBattle.filters.push({ ...filterset });
		expect(query.getFilterWhere(filter)).toEqual({
			sql: "battle_pokemon_id > 0 AND end_time > UNIX_TIMESTAMP()",
			values: []
		});
	});

	it("preserves permission stripping for inactive bosses", () => {
		const filter = getDefaultStationFilter();
		filter.enabled = true;
		filter.maxBattle.enabled = true;
		const context = new FeaturePermissionContext({ everywhere: [Features.STATION], areas: [] }, [
			Features.STATION,
			Features.MAX_BATTLE
		]);
		const data = {
			...station,
			id: "station-test",
			lat: 1,
			lon: 2,
			is_inactive: 1
		} as MinMapObject<StationData>;
		const query = new StationQuery();
		expect(query.filter({ ...data }, filter, null, context)).toBe(false);
		filter.stationPlain.enabled = true;
		expect(query.filter(data, filter, null, context)).toBe(true);
		expect(data).not.toHaveProperty("battle_pokemon_id");
		expect(hasMaxBattle(data)).toBe(false);
	});
});
