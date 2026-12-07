import type { GymData } from "@/lib/types/mapObjectData/gym";
import type { BiomeData } from "@/lib/types/mapObjectData/biome";
import type { NestData } from "@/lib/types/mapObjectData/nest";
import type { PokemonData } from "@/lib/types/mapObjectData/pokemon";
import type { PokestopData } from "@/lib/types/mapObjectData/pokestop";
import type { RouteData } from "@/lib/types/mapObjectData/route";
import type { S2CellData } from "@/lib/types/mapObjectData/s2cell";
import type { SpawnpointData } from "@/lib/types/mapObjectData/spawnpoint";
import type { StationData } from "@/lib/types/mapObjectData/station";
import type { TappableData } from "@/lib/types/mapObjectData/tappable";
import type { LocationData } from "$lib/types/mapObjectData/location";

export enum MapObjectType {
	POKEMON = "pokemon",
	POKESTOP = "pokestop",
	GYM = "gym",
	STATION = "station",
	S2_CELL = "s2cell",
	NEST = "nest",
	BIOME = "biome",
	SPAWNPOINT = "spawnpoint",
	ROUTE = "route",
	TAPPABLE = "tappable"
}

export enum ClientMapObjectType {
	LOCATION = "location"
}

export type MapData =
	| PokemonData
	| PokestopData
	| GymData
	| StationData
	| NestData
	| BiomeData
	| SpawnpointData
	| RouteData
	| TappableData
	| S2CellData
	| LocationData;

export type QueryableMapData = Exclude<MapData, LocationData>;

export type FortImage = {
	image_id: string;
	image_url: string;
	creation_timestamp_ms: number;
	num_votes_from_game: number;
	num_votes_niantic_wide: number;
};

export function getFortCoverPhotoUrl(
	url: string | null | undefined,
	images?: readonly FortImage[]
) {
	return url || images?.find((photo) => photo.image_url)?.image_url;
}

export function getFortPhotoLikes(images: readonly FortImage[]): number {
	return images.reduce((total, image) => total + image.num_votes_niantic_wide, 0);
}

export type MinMapObject<T extends MapData> = Omit<T, "type" | "mapId">;

export const allMapObjectTypes = Object.values(MapObjectType);
