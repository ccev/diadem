<script lang="ts">
	import type { FuzzyResult } from "@nozbe/microfuzz";
	import {
		type AnySearchEntry,
		SearchableType,
		setSearchedGeometry,
		setSearchedLocation
	} from "@/lib/services/search.svelte";
	import {
		setActiveSearchContest,
		setActiveSearchInvasion,
		setActiveSearchKecleon,
		setActiveSearchLure,
		setActiveSearchMaxBattleBoss,
		setActiveSearchNest,
		setActiveSearchPokemon,
		setActiveSearchQuest,
		setActiveSearchRaidBoss,
		setActiveSearchRaidLevel
	} from "@/lib/features/activeSearch.svelte";
	import { resize } from "@/lib/services/assets";
	import {
		getIconInvasion,
		getIconItem,
		getIconPokemon,
		getIconPokestop,
		getIconRaidEgg,
		getIconReward
	} from "@/lib/services/uicons.svelte";
	import SearchItem from "@/components/ui/search/SearchItem.svelte";
	import { m } from "@/lib/paraglide/messages";
	import { getFeatureJump } from "@/lib/utils/geo";
	import { jumpTo } from "@/lib/map/utils";
	import { closeSearchModal } from "@/lib/ui/modal.svelte";
	import { getContestIcon, KECLEON_ID } from "@/lib/utils/pokestopUtils";
	import { point } from "@turf/turf";
	import { Coords } from "@/lib/utils/coordinates";
	import { openMapObjectFromId } from "@/lib/features/directLinks.svelte";
	import { MapObjectType } from "@/lib/mapObjects/mapObjectTypes";
	import { isSupportedFeature } from "@/lib/services/supportedFeatures";
	import { backgroundGeometryLookup } from "@/lib/services/search.svelte";

	let {
		results,
		onLocationSelect = closeSearchModal
	}: {
		results: FuzzyResult<AnySearchEntry>[];
		onLocationSelect?: (name: string) => void;
	} = $props();
</script>

{#each results as result (result)}
	{@const entry = result.item}
	{#if entry.type === SearchableType.POKEMON}
		<SearchItem
			{result}
			onselect={() => {
				setActiveSearchPokemon({ pokemon_id: entry.id, form: entry.form });
			}}
			imageUrl={resize(getIconPokemon({ pokemon_id: entry.id, form: entry.form }), { width: 64 })}
		/>
	{:else if entry.type === SearchableType.AREA}
		<SearchItem
			{result}
			onselect={() => {
				const params = getFeatureJump(entry.feature);
				jumpTo(params.coords, params.zoom);
				setSearchedGeometry(entry.feature.geometry);
				onLocationSelect(entry.name);
			}}
		/>
	{:else if entry.type === SearchableType.ADDRESS}
		<SearchItem
			{result}
			onselect={() => {
				const params = getFeatureJump(point(entry.point, undefined, { bbox: entry.bbox }));
				jumpTo(params.coords, params.zoom);

				if (entry.geometry) {
					setSearchedGeometry(entry.geometry);
				} else if (isSupportedFeature("geometryLookup")) {
					backgroundGeometryLookup(entry.key, params.coords).then();
				} else {
					setSearchedLocation(params.coords);
				}

				onLocationSelect(entry.name);
			}}
		/>
	{:else if entry.type === SearchableType.COORDINATES}
		<SearchItem
			{result}
			onselect={() => {
				const coords = new Coords(entry.lat, entry.lon);
				jumpTo(coords, 16);
				setSearchedLocation(coords);
				onLocationSelect(entry.name);
			}}
		/>
	{:else if entry.type === SearchableType.QUEST}
		<SearchItem
			{result}
			onselect={() => {
				setActiveSearchQuest(entry.name, entry.reward);
			}}
			imageUrl={resize(getIconReward(entry.reward.type, entry.reward.info), { width: 64 })}
		/>
	{:else if entry.type === SearchableType.KECLEON}
		<SearchItem
			{result}
			onselect={() => {
				setActiveSearchKecleon();
			}}
			imageUrl={resize(getIconPokemon({ pokemon_id: KECLEON_ID }), { width: 64 })}
		/>
	{:else if entry.type === SearchableType.CONTEST}
		<SearchItem
			{result}
			onselect={() => {
				setActiveSearchContest(entry.name, entry.rankingStandard, entry.focus);
			}}
			imageUrl={resize(getContestIcon(entry.focus), { width: 64 })}
		/>
	{:else if entry.type === SearchableType.LURE}
		<SearchItem
			{result}
			onselect={() => {
				setActiveSearchLure(entry.name, entry.itemId);
			}}
			imageUrl={resize(getIconItem(entry.itemId), { width: 64 })}
		/>
	{:else if entry.type === SearchableType.INVASION}
		<SearchItem
			{result}
			onselect={() => {
				setActiveSearchInvasion(entry.name, entry.characterId);
			}}
			imageUrl={resize(getIconInvasion(entry.characterId, true), { width: 64 })}
		/>
	{:else if entry.type === SearchableType.RAID_BOSS}
		<SearchItem
			{result}
			onselect={() => {
				setActiveSearchRaidBoss(entry.name, entry.pokemon_id, entry.form, entry.temp_evolution_id);
			}}
			imageUrl={resize(getIconPokemon(entry), { width: 64 })}
		/>
	{:else if entry.type === SearchableType.RAID_LEVEL}
		<SearchItem
			{result}
			onselect={() => {
				setActiveSearchRaidLevel(entry.name, entry.level);
			}}
			imageUrl={resize(getIconRaidEgg(entry.level), { width: 64 })}
		/>
	{:else if entry.type === SearchableType.MAX_BATTLE_BOSS}
		<SearchItem
			{result}
			onselect={() => {
				setActiveSearchMaxBattleBoss(entry.name, entry.pokemon_id, entry.form, entry.bread_mode);
			}}
			imageUrl={resize(getIconPokemon(entry), { width: 64 })}
		/>
	{:else if entry.type === SearchableType.NEST}
		<SearchItem
			{result}
			onselect={() => {
				setActiveSearchNest(entry.pokemon_id, entry.form);
			}}
			imageUrl={resize(getIconPokemon(entry), { width: 64 })}
		/>
	{:else if entry.type === SearchableType.POKESTOP}
		<SearchItem
			{result}
			fortImage={true}
			onselect={() => {
				openMapObjectFromId(MapObjectType.POKESTOP, entry.key);
				closeSearchModal();
			}}
		/>
	{:else if entry.type === SearchableType.GYM}
		<SearchItem
			{result}
			fortImage={true}
			onselect={() => {
				openMapObjectFromId(MapObjectType.GYM, entry.key);
				closeSearchModal();
			}}
		/>
	{/if}
{/each}
