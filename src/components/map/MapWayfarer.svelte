<script lang="ts">
	import type * as maplibre from "maplibre-gl";
	import { GeoJSON, FillLayer, LineLayer, CircleLayer, SymbolLayer } from "svelte-maplibre";
	import type { ExpressionSpecification } from "maplibre-gl";
	import { SELECTED_MAP_OBJECT_SCALE } from "@/lib/constants";
	import { MapObjectType } from "@/lib/mapObjects/mapObjectTypes";
	import {
		MapSourceId,
		WayfarerLayerId,
		updateMapGeojsonSource,
		L14_HIGHLIGHT
	} from "@/lib/map/layers";
	import {
		fetchWayfarerForts,
		generateFortGeoJSON,
		generateWayfarerData,
		wayfarerMapClickHandler,
		getWayfarerColors,
		getWayfarerSelection,
		WAYFARER_CELLS_14_MIN_ZOOM,
		WAYFARER_CELLS_17_MIN_ZOOM,
		WAYFARER_DIAMOND_WHITE_ID,
		WAYFARER_DIAMOND_PINK_ID,
		WAYFARER_FORTS_MIN_ZOOM,
		WAYFARER_LABELS_MIN_ZOOM,
		getWayfarerStyle
	} from "@/lib/features/wayfarerMap.svelte";
	import MapCommon from "@/components/map/MapCommon.svelte";
	import MarkerCurrentLocation from "@/components/map/MarkerCurrentLocation.svelte";
	import { getInitialMapPositionMain } from "$lib/map/mapPositionParams.svelte";
	import { getUserSettings, updateMapPosition } from "@/lib/services/userSettings.svelte";
	import { Coords } from "@/lib/utils/coordinates";
	import { getS2CellsInBounds } from "@/lib/utils/s2";
	import type { FeatureCollection, Point, Polygon } from "geojson";

	let {
		map = $bindable()
	}: {
		map?: maplibre.Map | undefined;
	} = $props();

	const mapPosition = getInitialMapPositionMain();

	const selectedFortFeatureId = $derived.by(() => {
		const selected = getWayfarerSelection();
		if (selected?.type === MapObjectType.POKESTOP) return `p-${selected.id}`;
		if (selected?.type === MapObjectType.GYM) return `g-${selected.id}`;
		return "";
	});
	const isSelectedFort: ExpressionSpecification = $derived([
		"==",
		["get", "id"],
		selectedFortFeatureId
	]);
	const fortScale: ExpressionSpecification = $derived([
		"case",
		isSelectedFort,
		SELECTED_MAP_OBJECT_SCALE,
		1
	]);

	let fortData: FeatureCollection<Point> = $state(featureCollectionEmpty());
	let cells14Data: FeatureCollection<Polygon> = $state(featureCollectionEmpty());
	let cells17Data: FeatureCollection<Polygon> = $state(featureCollectionEmpty());
	let labelsData: FeatureCollection<Point> = $state(featureCollectionEmpty());

	function featureCollectionEmpty<T extends Point | Polygon>() {
		return { type: "FeatureCollection" as const, features: [] } as FeatureCollection<T>;
	}

	function makeDiamondImage(fill: string, stroke: string): ImageData {
		const size = 32;
		const canvas = document.createElement("canvas");
		canvas.width = size;
		canvas.height = size;
		const ctx = canvas.getContext("2d")!;
		ctx.beginPath();
		ctx.moveTo(size / 2, 2);
		ctx.lineTo(size - 2, size / 2);
		ctx.lineTo(size / 2, size - 2);
		ctx.lineTo(2, size / 2);
		ctx.closePath();
		ctx.fillStyle = fill;
		ctx.fill();
		ctx.strokeStyle = stroke;
		ctx.lineWidth = 3;
		ctx.stroke();
		return ctx.getImageData(0, 0, size, size);
	}

	function loadDiamondImages(m: maplibre.Map) {
		const c = getWayfarerColors();
		if (!m.hasImage(WAYFARER_DIAMOND_WHITE_ID)) {
			m.addImage(WAYFARER_DIAMOND_WHITE_ID, makeDiamondImage(c.fortGym, c.fortGymStroke));
		}
		if (!m.hasImage(WAYFARER_DIAMOND_PINK_ID)) {
			m.addImage(
				WAYFARER_DIAMOND_PINK_ID,
				makeDiamondImage(c.fortSponsored, c.fortSponsoredStroke)
			);
		}
	}

	async function updateWayfarerData(map: maplibre.Map) {
		const zoom = map.getZoom();
		const mapBounds = map.getBounds();
		const bounds = {
			minLat: mapBounds.getSouth(),
			maxLat: mapBounds.getNorth(),
			minLon: mapBounds.getWest(),
			maxLon: mapBounds.getEast()
		};

		const l14Cells =
			zoom >= WAYFARER_CELLS_14_MIN_ZOOM ? getS2CellsInBounds(bounds, 14) : undefined;
		const showForts = zoom >= WAYFARER_FORTS_MIN_ZOOM;
		if (l14Cells?.length) {
			const cellIds = l14Cells.map((cellId) => cellId.toString());
			const nextGymsOnly = !showForts;
			await fetchWayfarerForts(cellIds, nextGymsOnly);
		}

		const { cells14, cells17, labels } = generateWayfarerData(bounds, zoom, l14Cells);
		cells14Data = cells14;
		cells17Data = cells17;
		labelsData = zoom >= WAYFARER_LABELS_MIN_ZOOM ? labels : featureCollectionEmpty();
		fortData = showForts ? generateFortGeoJSON() : featureCollectionEmpty();

		updateMapGeojsonSource(map, MapSourceId.WAYFARER_FORTS, fortData);
		updateMapGeojsonSource(map, MapSourceId.WAYFARER_CELLS_14, cells14Data);
		updateMapGeojsonSource(map, MapSourceId.WAYFARER_CELLS_17, cells17Data);
		updateMapGeojsonSource(map, MapSourceId.WAYFARER_CELL_LABELS, labelsData);
	}
</script>

<MapCommon
	bind:map
	initialCenter={Coords.infer(mapPosition.center)}
	initialZoom={mapPosition.zoom}
	onload={(loadedMap) => {
		loadDiamondImages(loadedMap);
		loadedMap.on("styledataloading", () => {
			loadDiamondImages(loadedMap);
			updateWayfarerData(loadedMap);

			loadedMap?.once("styledata", () => {
				updateMapGeojsonSource(loadedMap, MapSourceId.WAYFARER_FORTS, fortData);
			});
		});

		loadedMap.on("click", wayfarerMapClickHandler);

		loadedMap.on("moveend", () => {
			updateWayfarerData(loadedMap);

			const us = getUserSettings();
			us.mapPosition.zoom = loadedMap.getZoom();
			us.mapPosition.center = loadedMap.getCenter();
			updateMapPosition();
		});

		updateWayfarerData(loadedMap);
	}}
	style={getWayfarerStyle()}
>
	<GeoJSON id={MapSourceId.WAYFARER_CELLS_17} data={cells17Data}>
		<FillLayer
			id={WayfarerLayerId.CELLS_17_FILL}
			paint={{
				"fill-color": ["get", "fillColor"],
				"fill-opacity": 0.5
			}}
		/>
		<LineLayer
			id={WayfarerLayerId.CELLS_17_LINE}
			layout={{ "line-cap": "round", "line-join": "round" }}
			paint={{
				"line-color": ["get", "strokeColor"],
				"line-width": 1
			}}
		/>
	</GeoJSON>

	<GeoJSON id={MapSourceId.WAYFARER_CELLS_14} data={cells14Data}>
		<FillLayer
			id={WayfarerLayerId.CELLS_14_FILL}
			paint={{
				"fill-color": ["get", "fillColor"],
				"fill-opacity": 0.5
			}}
		/>
		<LineLayer
			id={WayfarerLayerId.CELLS_14_LINE}
			filter={["==", ["get", "l14Highlight"], ""] as ExpressionSpecification}
			layout={{ "line-cap": "round", "line-join": "round" }}
			paint={{
				"line-color": ["get", "strokeColor"],
				"line-width": 2
			}}
		/>
		<LineLayer
			id={WayfarerLayerId.CELLS_14_LINE_RED}
			filter={["==", ["get", "l14Highlight"], L14_HIGHLIGHT.RED] as ExpressionSpecification}
			layout={{ "line-cap": "round", "line-join": "round" }}
			paint={{
				"line-color": ["get", "strokeColor"],
				"line-width": 2.5
			}}
		/>
		<LineLayer
			id={WayfarerLayerId.CELLS_14_LINE_AMBER}
			filter={["==", ["get", "l14Highlight"], L14_HIGHLIGHT.AMBER] as ExpressionSpecification}
			layout={{ "line-cap": "round", "line-join": "round" }}
			paint={{
				"line-color": ["get", "strokeColor"],
				"line-width": 2.5
			}}
		/>
		<LineLayer
			id={WayfarerLayerId.CELLS_14_LINE_GREEN}
			filter={["==", ["get", "l14Highlight"], L14_HIGHLIGHT.GREEN] as ExpressionSpecification}
			layout={{ "line-cap": "round", "line-join": "round" }}
			paint={{
				"line-color": ["get", "strokeColor"],
				"line-width": 2.5
			}}
		/>
	</GeoJSON>

	<GeoJSON id={MapSourceId.WAYFARER_FORTS} data={fortData}>
		<CircleLayer
			id={WayfarerLayerId.FORT_CIRCLES}
			filter={["==", ["get", "fortType"], "p"] as ExpressionSpecification}
			paint={{
				"circle-radius": ["*", 5, fortScale],
				"circle-color": ["get", "circleColor"],
				"circle-stroke-color": ["get", "circleStrokeColor"],
				"circle-stroke-width": 1.5
			}}
			hoverCursor="pointer"
		/>
		<SymbolLayer
			id={WayfarerLayerId.FORT_DIAMONDS}
			filter={["==", ["get", "fortType"], "g"] as ExpressionSpecification}
			layout={{
				"icon-image": ["get", "iconImage"],
				"icon-size": ["*", 0.5, fortScale],
				"icon-allow-overlap": true,
				"icon-ignore-placement": true
			}}
			hoverCursor="pointer"
		/>
		<SymbolLayer
			id={WayfarerLayerId.FORT_PHOTO_SCORES}
			minzoom={WAYFARER_CELLS_17_MIN_ZOOM}
			filter={["has", "photoScore"] as ExpressionSpecification}
			layout={{
				"text-field": ["to-string", ["get", "photoScore"]],
				"text-size": 13,
				"text-anchor": "bottom",
				"text-offset": [
					"case",
					isSelectedFort,
					["literal", [0, -0.5 * SELECTED_MAP_OBJECT_SCALE]],
					["literal", [0, -0.5]]
				],
				"text-allow-overlap": true,
				"text-ignore-placement": true
			}}
			paint={{
				"text-color": ["get", "labelText"],
				"text-halo-color": ["get", "circleStrokeColor"],
				"text-halo-width": 1.5
			}}
			hoverCursor="pointer"
		/>
	</GeoJSON>

	<GeoJSON id={MapSourceId.WAYFARER_CELL_LABELS} data={labelsData}>
		<SymbolLayer
			id={WayfarerLayerId.CELL_LABELS}
			layout={{
				"text-field": ["get", "label"],
				"text-size": 16,
				"text-allow-overlap": true,
				"text-ignore-placement": true
			}}
			paint={{
				"text-color": ["get", "labelText"],
				"text-halo-color": ["get", "labelHalo"],
				"text-halo-width": 1.75
			}}
			hoverCursor="pointer"
		/>
	</GeoJSON>

	<MarkerCurrentLocation />
</MapCommon>
