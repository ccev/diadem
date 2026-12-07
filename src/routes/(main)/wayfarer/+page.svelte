<script lang="ts">
	import { m } from "@/lib/paraglide/messages";
	import Fabs from "@/components/ui/fab/Fabs.svelte";
	import { isWebglSupported } from "@/lib/map/utils";
	import ErrorPageWebGl from "@/components/ui/ErrorPageWebGl.svelte";
	import { onMount, tick } from "svelte";
	import MapMenuUi from "@/components/ui/MapMenuUi.svelte";
	import type * as maplibre from "maplibre-gl";
	import { fly } from "svelte/transition";
	import { clearMapPositionUrlParams } from "$lib/map/mapPositionParams.svelte";
	import { useMetadata } from "@/lib/ui/metadata.svelte";
	import MapWayfarer from "@/components/map/MapWayfarer.svelte";
	import PopupContainer from "@/components/ui/popups/PopupContainer.svelte";
	import { getWayfarerFortPopupProps } from "@/components/menus/wayfarer/WayfarerFortPopup.svelte";
	import {
		getWayfarerCellPopupProps,
		nextGymCards
	} from "@/components/menus/wayfarer/WayfarerCellPopup.svelte";
	import WayfarerTitle from "@/components/menus/wayfarer/WayfarerTitle.svelte";
	import {
		closeWayfarerPopup,
		getWayfarerSelection,
		getWayfarerStyleId,
		setWayfarerStyle
	} from "@/lib/features/wayfarerMap.svelte";
	import { MapObjectType, type MapData } from "@/lib/mapObjects/mapObjectTypes";
	import { closePopup } from "$lib/mapObjects/interact";

	let map: maplibre.Map | undefined = $state(undefined);

	useMetadata(() => ({ title: m.nav_wayfarer() }));

	onMount(async () => {
		await tick();
		closePopup();
		clearMapPositionUrlParams();
	});
</script>

{#snippet mapButtons()}
	<Fabs
		{map}
		searchMode="wayfarer"
		allowMapStyle
		getStyleId={getWayfarerStyleId}
		setStyle={setWayfarerStyle}
	/>
{/snippet}

{#snippet cellMain(data: MapData)}
	{@render nextGymCards(data, map)}
{/snippet}

{#snippet popup(alwaysExpanded: boolean)}
	<PopupContainer
		{alwaysExpanded}
		data={getWayfarerSelection()}
		resolveProps={(data) => {
			if (data.type === MapObjectType.S2_CELL) return getWayfarerCellPopupProps(cellMain);
			return getWayfarerFortPopupProps(data);
		}}
		onclose={closeWayfarerPopup}
	/>
{/snippet}

{#if !isWebglSupported()}
	<ErrorPageWebGl />
{:else}
	<MapMenuUi desktopRight={mapButtons}>
		{#snippet desktopRightSidebar()}
			{@render popup(true)}
		{/snippet}

		{#snippet mobileBottom()}
			{@render mapButtons()}
			{@render popup(false)}
		{/snippet}
	</MapMenuUi>

	<div
		class="fixed top-safe-inset-top left-[env(safe-area-inset-left)] right-[env(safe-area-inset-right)] z-20 px-2 max-w-md"
		transition:fly={{ duration: 90, y: -14 }}
	>
		<WayfarerTitle />
	</div>

	<MapWayfarer bind:map />
{/if}
