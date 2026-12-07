import { goto } from "$app/navigation";
import {
	getFortPhotoScore,
	rankWayfarerGymCandidates,
	type FortData,
	type WayfarerFortsRequest,
	type WayfarerFortsResponse,
	type WayfarerGymCandidate
} from "@/lib/features/wayfarerForts";
import { L14_HIGHLIGHT, WayfarerLayerId } from "@/lib/map/layers";
import type { Bounds } from "@/lib/mapObjects/mapBounds";
import { MapObjectType } from "@/lib/mapObjects/mapObjectTypes";
import {
	clearPopupVisibilityCheck,
	requestPopupVisibilityCheck
} from "@/lib/mapObjects/popupVisibility.svelte";
import { featureCollection } from "@turf/turf";
import type { Feature, FeatureCollection, Point, Polygon } from "geojson";
import type * as maplibre from "maplibre-gl";
import { geojson, s2 } from "s2js";
import type { MapStyle } from "@/lib/services/config/configTypes";
import type { GymData } from "@/lib/types/mapObjectData/gym";
import type { PokestopData } from "@/lib/types/mapObjectData/pokestop";
import type { S2CellData } from "@/lib/types/mapObjectData/s2cell";
import { getMapStyle } from "@/lib/utils/mapStyle";
import {
	clearOverlays,
	closeOverlay,
	getOverlayPayload,
	isReconcilingOverlays,
	registerOverlayHandler,
	replaceOverlay
} from "@/lib/ui/overlays.svelte";
import { encodeRequestBody, getHeaders, parseResponse } from "@/lib/utils/requests";
import { getS2CellCenter, getS2CellId, getS2CellsInBounds } from "@/lib/utils/s2";

export const WAYFARER_CELLS_14_MIN_ZOOM = 10;
export const WAYFARER_CELLS_17_MIN_ZOOM = 14.5;
export const WAYFARER_FORTS_MIN_ZOOM = 12.5;
export const WAYFARER_LABELS_MIN_ZOOM = 11.3;

export type WayfarerCellData = S2CellData & {
	fortCount: number;
	gymCount: number;
	nextGyms: WayfarerGymCandidate[];
};
type WayfarerSelection = GymData | PokestopData | WayfarerCellData;

const FETCH_CACHE_TTL_MS = 30_000;

let forts: FortData[] = $state([]);
let pokestopCounts: Record<string, number> = $state({});
let gymCounts: Record<string, number> = $state({});
let viewportNextGyms: WayfarerFortsResponse["nextGyms"];
let lastFetchKey: string = "";
let lastFetchAt = 0;
let activeFetchController: AbortController | undefined;
let selection = $state<WayfarerSelection | null>(null);
let invokedFromMap: boolean = $state(false);
let style: MapStyle | undefined = $state(undefined);

registerOverlayHandler("wayfarer-popup", (entries) => {
	const data = getOverlayPayload<WayfarerSelection>(entries.at(-1)) ?? null;
	if (selection && !data) clearPopupVisibilityCheck();
	selection = data;
});

export function getWayfarerStyle() {
	return style ? getMapStyle(style) : undefined;
}

export function getWayfarerStyleId() {
	return style?.id;
}

export function setWayfarerStyle(newStyle: MapStyle) {
	style = newStyle;
}

export function getWayfarerSelection() {
	return selection;
}

function openWayfarerPopup(data: WayfarerSelection, map: maplibre.Map) {
	selection = data;
	requestPopupVisibilityCheck({ data, map });
	replaceOverlay({
		kind: "wayfarer-popup",
		id: data.type === MapObjectType.S2_CELL ? "cell" : "fort",
		data
	});
}

export function openWayfarerFort(fort: FortData, map: maplibre.Map) {
	const data = { ...fort, deleted: 0 };
	const popupData: GymData | PokestopData =
		fort.type === "g"
			? { ...data, type: MapObjectType.GYM, mapId: `gym-${fort.id}` }
			: {
					...data,
					type: MapObjectType.POKESTOP,
					mapId: `pokestop-${fort.id}`,
					incident: [],
					quests: []
				};
	openWayfarerPopup(popupData, map);
}

function openWayfarerCell(id: string, fortCount: number, map: maplibre.Map) {
	const cellId = BigInt(id);
	let nextGyms = viewportNextGyms?.[id];
	if (!nextGyms) {
		const fortsInCell = forts.filter((fort) => getS2CellId(fort, 14) === cellId);
		nextGyms = rankWayfarerGymCandidates(fortsInCell);
	}

	const cell: WayfarerCellData = {
		...getS2CellCenter(cellId),
		id,
		type: MapObjectType.S2_CELL,
		mapId: `s2cell-${id}`,
		cellId,
		fortCount,
		gymCount: gymCounts[id] ?? 0,
		nextGyms
	};
	openWayfarerPopup(cell, map);
}

export function closeWayfarerPopup() {
	selection = null;
	clearPopupVisibilityCheck();
	if (!isReconcilingOverlays()) closeOverlay({ kind: "wayfarer-popup", id: "" });
}

function buildFetchKey(cellIds: string[], nextGymsOnly: boolean): string {
	const prefix = nextGymsOnly ? "n:" : "f:";
	if (cellIds.length === 0) return prefix;
	let min = cellIds[0];
	let max = cellIds[0];
	for (let i = 1; i < cellIds.length; i++) {
		const id = cellIds[i];
		if (id < min) min = id;
		else if (id > max) max = id;
	}
	return prefix + cellIds.length + ":" + min + ":" + max;
}

export function resetWayfarerFetchCache() {
	lastFetchKey = "";
	lastFetchAt = 0;
}

export async function fetchWayfarerForts(
	cellIds: string[],
	nextGymsOnly: boolean,
	force: boolean = false
) {
	const key = buildFetchKey(cellIds, nextGymsOnly);
	const now = Date.now();
	const cacheValid = key === lastFetchKey && now - lastFetchAt < FETCH_CACHE_TTL_MS;
	if (cacheValid && !force) return;

	activeFetchController?.abort();
	const controller = new AbortController();
	activeFetchController = controller;

	try {
		const encoded = encodeRequestBody({ cellIds, nextGymsOnly } satisfies WayfarerFortsRequest);
		const response = await fetch("/api/wayfarer/forts", {
			body: encoded.body,
			headers: getHeaders(encoded.contentType),
			method: "POST",
			signal: controller.signal
		});
		if (!response.ok || controller.signal.aborted) return;

		const data = await parseResponse<WayfarerFortsResponse>(response);
		if (controller.signal.aborted) return;

		pokestopCounts = data.pokestopCounts ?? {};
		gymCounts = data.gymCounts ?? {};
		forts = data.forts ?? [];
		viewportNextGyms = data.nextGyms;
		lastFetchKey = key;
		lastFetchAt = now;
	} catch (e) {
		if (controller.signal.aborted) return;
		console.error("Failed to fetch wayfarer forts:", e);
	}
}

export type WayfarerColors = {
	// L14 cells
	l14Stroke: string;
	l14StrokeRed: string;
	l14StrokeAmber: string;
	l14StrokeGreen: string;
	l14FillRed: string;
	l14FillAmber: string;
	l14FillGreen: string;
	// L17 cells
	l17Stroke: string;
	l17Fill: string;
	// Forts
	fortPokestop: string;
	fortPokestopStroke: string;
	fortSponsored: string;
	fortSponsoredStroke: string;
	fortGym: string;
	fortGymStroke: string;
	// Labels
	labelText: string;
};

export function getWayfarerColors(): WayfarerColors {
	const s = getComputedStyle(document.documentElement);
	return {
		l14Stroke: s.getPropertyValue("--wayfarer-l14-stroke"),
		l14StrokeRed: s.getPropertyValue("--wayfarer-l14-stroke-red"),
		l14StrokeAmber: s.getPropertyValue("--wayfarer-l14-stroke-amber"),
		l14StrokeGreen: s.getPropertyValue("--wayfarer-l14-stroke-green"),
		l14FillRed: s.getPropertyValue("--wayfarer-l14-fill-red"),
		l14FillAmber: s.getPropertyValue("--wayfarer-l14-fill-amber"),
		l14FillGreen: s.getPropertyValue("--wayfarer-l14-fill-green"),
		l17Stroke: s.getPropertyValue("--wayfarer-l17-stroke"),
		l17Fill: s.getPropertyValue("--wayfarer-l17-fill"),
		fortPokestop: s.getPropertyValue("--wayfarer-fort-pokestop"),
		fortPokestopStroke: s.getPropertyValue("--wayfarer-fort-pokestop-stroke"),
		fortSponsored: s.getPropertyValue("--wayfarer-fort-sponsored"),
		fortSponsoredStroke: s.getPropertyValue("--wayfarer-fort-sponsored-stroke"),
		fortGym: s.getPropertyValue("--wayfarer-fort-gym"),
		fortGymStroke: s.getPropertyValue("--wayfarer-fort-gym-stroke"),
		labelText: s.getPropertyValue("--wayfarer-label-text")
	};
}

export const WAYFARER_DIAMOND_WHITE_ID = "wayfarer-diamond-white";
export const WAYFARER_DIAMOND_PINK_ID = "wayfarer-diamond-pink";

export function generateFortGeoJSON(): FeatureCollection<Point, FortPointProperties> {
	const colors = getWayfarerColors();
	return featureCollection(
		forts.map((fort) => {
			const isSponsored = !!(fort.partner_id || fort.sponsor_id);
			const properties: FortPointProperties = {
				id: `${fort.type}-${fort.id}`,
				fortType: fort.type,
				isSponsored,
				circleColor: isSponsored ? colors.fortSponsored : colors.fortPokestop,
				circleStrokeColor: isSponsored ? colors.fortSponsoredStroke : colors.fortPokestopStroke,
				iconImage: isSponsored ? WAYFARER_DIAMOND_PINK_ID : WAYFARER_DIAMOND_WHITE_ID,
				labelText: colors.labelText,
				fortName: fort.name ?? "",
				fortId: fort.id,
				fortDescription: fort.description ?? "",
				fortUpdated: fort.updated,
				fortFirstSeen: fort.first_seen_timestamp,
				fortPartnerId: fort.partner_id,
				fortSponsorId: fort.sponsor_id
			};

			if (fort.type === "p" && fort.images) {
				properties.photoScore = getFortPhotoScore(fort.images);
			}

			return {
				type: "Feature",
				geometry: { type: "Point", coordinates: [fort.lon, fort.lat] },
				properties
			};
		})
	);
}

export type FortPointProperties = {
	id: string;
	fortType: "p" | "g";
	isSponsored: boolean;
	circleColor: string;
	circleStrokeColor: string;
	iconImage: string;
	labelText: string;
	photoScore?: number;
	fortName: string;
	fortId: string;
	fortDescription: string;
	fortUpdated: number;
	fortFirstSeen: number;
	fortPartnerId?: string;
	fortSponsorId?: number;
};

type S2CellPolygonProperties = {
	id: string;
	strokeColor: string;
	fillColor: string;
	l14Highlight: "" | "red" | "amber" | "green";
	cellId: string;
	fortCount: number;
};

type L14LabelProperties = {
	id: string;
	label: string;
	cellId: string;
	fortCount: number;
	labelText: string;
	labelHalo: string;
};

export function generateWayfarerData(
	bounds: Bounds,
	zoom: number,
	l14Cells: readonly bigint[] | undefined
) {
	const l17Cells = zoom >= WAYFARER_CELLS_17_MIN_ZOOM ? getS2CellsInBounds(bounds, 17) : undefined;

	const cells14Features: Feature<Polygon, S2CellPolygonProperties>[] = [];
	const cells17Features: Feature<Polygon, S2CellPolygonProperties>[] = [];
	const labelFeatures: Feature<Point, L14LabelProperties>[] = [];

	if (l14Cells) {
		const c = getWayfarerColors();
		for (const cellId of l14Cells) {
			const key = cellId.toString();
			const gyms = gymCounts[key] ?? 0;
			const count = (pokestopCounts[key] ?? 0) + gyms;

			const cell = s2.Cell.fromCellID(cellId);
			const polygon = geojson.toGeoJSON(cell) as Polygon;
			const center = getS2CellCenter(cellId);

			let fillColor = "transparent";
			let strokeColor = c.l14Stroke;
			let l14Highlight: "" | "red" | "amber" | "green" = "";

			const highlight = getWayfarerCellHighlight(count, gyms);
			if (highlight === "red") {
				fillColor = c.l14FillRed;
				strokeColor = c.l14StrokeRed;
				l14Highlight = L14_HIGHLIGHT.RED;
			} else if (highlight === "amber") {
				fillColor = c.l14FillAmber;
				strokeColor = c.l14StrokeAmber;
				l14Highlight = L14_HIGHLIGHT.AMBER;
			} else if (highlight === "green") {
				fillColor = c.l14FillGreen;
				strokeColor = c.l14StrokeGreen;
				l14Highlight = L14_HIGHLIGHT.GREEN;
			}

			cells14Features.push({
				type: "Feature",
				geometry: polygon,
				properties: {
					id: "l14-" + key,
					strokeColor,
					fillColor,
					l14Highlight,
					cellId: key,
					fortCount: count
				}
			});

			if (count > 0) {
				labelFeatures.push({
					type: "Feature",
					geometry: { type: "Point", coordinates: [center.lon, center.lat] },
					properties: {
						id: "l14-label-" + key,
						label: count.toString(),
						cellId: key,
						fortCount: count,
						labelText: c.labelText,
						labelHalo: strokeColor
					}
				});
			}
		}
	}

	if (l17Cells) {
		const occupiedCells = new Set(forts.map((fort) => getS2CellId(fort, 17)));
		const c = getWayfarerColors();
		for (const cellId of l17Cells) {
			const key = cellId.toString();
			const cell = s2.Cell.fromCellID(cellId);
			const polygon = geojson.toGeoJSON(cell) as Polygon;

			cells17Features.push({
				type: "Feature",
				geometry: polygon,
				properties: {
					id: "l17-" + key,
					strokeColor: c.l17Stroke,
					fillColor: occupiedCells.has(cellId) ? c.l17Fill : "transparent",
					l14Highlight: "",
					cellId: key,
					fortCount: 0
				}
			});
		}
	}

	return {
		cells14: featureCollection(cells14Features),
		cells17: featureCollection(cells17Features),
		labels: featureCollection(labelFeatures)
	};
}

function getRenderedFeature(event: maplibre.MapMouseEvent, layerIds: WayfarerLayerId[]) {
	const { target: map, point } = event;
	const layers = layerIds.filter((id) => map.getLayer(id));
	if (!layers.length) return;

	return map.queryRenderedFeatures(point, { layers })[0];
}

export function wayfarerMapClickHandler(event: maplibre.MapMouseEvent) {
	if (event.originalEvent.defaultPrevented) return;

	const map = event.target;
	const fortFeature = getRenderedFeature(event, [
		WayfarerLayerId.FORT_CIRCLES,
		WayfarerLayerId.FORT_DIAMONDS,
		WayfarerLayerId.FORT_PHOTO_SCORES
	]);
	const fortProperties = fortFeature?.properties as FortPointProperties | undefined;
	const fort =
		fortProperties &&
		forts.find(
			(entry) => entry.id === fortProperties.fortId && entry.type === fortProperties.fortType
		);
	if (fort) {
		openWayfarerFort(fort, map);
		return;
	}

	let cell = getRenderedFeature(event, [WayfarerLayerId.CELL_LABELS]);
	if (!cell && map.getZoom() < WAYFARER_LABELS_MIN_ZOOM) {
		cell = getRenderedFeature(event, [WayfarerLayerId.CELLS_14_FILL]);
	}

	if (!cell) {
		closeWayfarerPopup();
		return;
	}

	const { cellId, fortCount } = cell.properties as Pick<L14LabelProperties, "cellId" | "fortCount">;
	openWayfarerCell(cellId, fortCount, map);
}

export function openWayfarerMap() {
	clearOverlays();
	const navigation = goto("/wayfarer");
	prepareOpenWayfarerMap();
	return navigation;
}

export function prepareOpenWayfarerMap() {
	invokedFromMap = true;
}

export function getWayfarerInvokedFromMap() {
	return invokedFromMap;
}

export function getPokestopsRequiredForNewGym(count: number, gyms: number): number {
	const threshold = gyms <= 0 ? 2 : gyms <= 1 ? 6 : gyms <= 2 ? 20 : Infinity;
	if (threshold === Infinity || count >= threshold) return 0;
	return threshold - count;
}

export function getWayfarerCellHighlight(
	count: number,
	gyms: number
): "" | "red" | "amber" | "green" {
	if (count <= 0) return "";
	if (gyms >= 3) return "red";
	const remaining = getPokestopsRequiredForNewGym(count, gyms);
	if (remaining === 2) return "amber";
	if (remaining === 1) return "green";
	return "";
}
