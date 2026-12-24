import type { AnyFilter } from "@/lib/features/filters/filters";
import type { Bounds } from "@/lib/mapObjects/mapBounds";
import type { MapData } from "@/lib/mapObjects/mapObjectTypes";
import { MapObjectType } from "@/lib/mapObjects/mapObjectTypes";
import {
	type MapObjectQuery,
	type MapObjectResponse
} from "@/lib/server/queryMapObjects/MapObjectQuery";
import { isFortApiEnabled } from "@/lib/server/api/golbat/fortAvailability";
import { isValidGolbatId } from "@/lib/server/api/golbat/http";
import { ApiGymQuery } from "@/lib/server/queryMapObjects/queryGymApi";
import { ApiPokestopQuery } from "@/lib/server/queryMapObjects/queryPokestopApi";
import { ApiStationQuery } from "@/lib/server/queryMapObjects/queryStationApi";
import { GymQuery } from "@/lib/server/queryMapObjects/queryGym";
import { NestQuery } from "@/lib/server/queryMapObjects/queryNest";
import { BiomeQuery } from "@/lib/server/queryMapObjects/queryBiome";
import { PokemonQuery } from "@/lib/server/queryMapObjects/queryPokemon";
import { PokestopQuery } from "@/lib/server/queryMapObjects/queryPokestop";
import { RouteQuery } from "@/lib/server/queryMapObjects/queryRoute";
import { SpawnpointQuery } from "@/lib/server/queryMapObjects/querySpawnpoint";
import { StationQuery } from "@/lib/server/queryMapObjects/queryStation";
import { TappableQuery } from "@/lib/server/queryMapObjects/queryTappable";
import type { FeaturePermissionContext, PermittedPolygon } from "@/lib/services/user/checkPerm";
import { error } from "@sveltejs/kit";

const registry: Partial<Record<MapObjectType, MapObjectQuery<any, any>>> = {
	[MapObjectType.GYM]: new GymQuery(),
	[MapObjectType.POKESTOP]: new PokestopQuery(),
	[MapObjectType.POKEMON]: new PokemonQuery(),
	[MapObjectType.STATION]: new StationQuery(),
	[MapObjectType.NEST]: new NestQuery(),
	[MapObjectType.BIOME]: new BiomeQuery(),
	[MapObjectType.SPAWNPOINT]: new SpawnpointQuery(),
	[MapObjectType.ROUTE]: new RouteQuery(),
	[MapObjectType.TAPPABLE]: new TappableQuery()
};

export const fortApiRegistry = {
	[MapObjectType.GYM]: new ApiGymQuery(),
	[MapObjectType.POKESTOP]: new ApiPokestopQuery(),
	[MapObjectType.STATION]: new ApiStationQuery()
} satisfies Partial<Record<MapObjectType, MapObjectQuery<any, any>>>;

export function getQuery(
	type: MapObjectType,
	useApi = isFortApiEnabled()
): MapObjectQuery<any, any> {
	if (useApi && Object.hasOwn(fortApiRegistry, type)) {
		return fortApiRegistry[type as keyof typeof fortApiRegistry];
	}
	const query = registry[type];
	if (!query) error(404);
	return query;
}

export async function queryMapObjects<Data extends MapData>(
	type: MapObjectType,
	bounds: Bounds,
	filter: AnyFilter | undefined,
	polygon: PermittedPolygon = null,
	since?: number,
	limit?: number,
	context?: FeaturePermissionContext,
	signal?: AbortSignal
): Promise<MapObjectResponse<Data>> {
	if (filter !== undefined && !filter.enabled) {
		return { examined: 0, data: [] };
	}

	return getQuery(type).getMultiple(bounds, filter, polygon, since, limit, context, signal);
}

export async function querySingleMapObject(
	type: MapObjectType,
	id: string,
	thisFetch: typeof fetch = fetch,
	context?: FeaturePermissionContext,
	signal?: AbortSignal
) {
	// Reject malformed links before a failed fort lookup can fall back to SQL.
	if (
		(type === MapObjectType.POKEMON || Object.hasOwn(fortApiRegistry, type)) &&
		!isValidGolbatId(id)
	) {
		error(400, "Invalid map object ID");
	}
	return getQuery(type).getSingle(id, thisFetch, context, signal);
}
