<script lang="ts">
	import BottomNav from "@/components/ui/BottomNav.svelte";
	import Onboarding from "@/components/menus/onboarding/Onboarding.svelte";
	import {
		getUserSettings,
		isInitialCenterPending,
		updateUserSettings
	} from "@/lib/services/userSettings.svelte";
	import { getConfig } from "@/lib/services/config/config";
	import { getCurrentSelectedData } from "@/lib/mapObjects/currentSelectedState.svelte.js";
	import WeatherOverview from "@/components/map/WeatherOverview.svelte";
	import DataLimitNotice from "@/components/map/DataLimitNotice.svelte";
	import { isSupportedFeature } from "@/lib/services/supportedFeatures";
	import { closeMenu, getOpenedMenu, Menu } from "@/lib/ui/menus.svelte.js";
	import Fabs from "@/components/ui/fab/Fabs.svelte";
	import PopupContainer from "@/components/ui/popups/PopupContainer.svelte";
	import DesktopMenu from "@/components/menus/DesktopMenu.svelte";
	import {
		getIsLoading,
		hasLoadedFeature,
		LoadedFeature
	} from "@/lib/services/initialLoad.svelte.js";
	import { isMenuSidebar, isUiLeft } from "@/lib/utils/device";
	import Home from "@/components/custom/Home.svelte";
	import { isWebglSupported } from "@/lib/map/utils";
	import ErrorPage from "@/components/ui/ErrorPage.svelte";
	import * as m from "@/lib/paraglide/messages";
	import Button from "@/components/ui/input/Button.svelte";
	import DiscordIcon from "@/components/icons/DiscordIcon.svelte";
	import { startLogin } from "@/lib/services/user/login";
	import QuestFilterset from "@/components/menus/filters/filterset/quest/QuestFilterset.svelte";
	import RaidFilterset from "@/components/menus/filters/filterset/raid/RaidFilterset.svelte";
	import PokemonFilterset from "@/components/menus/filters/filterset/pokemon/PokemonFilterset.svelte";
	import InvasionFilterset from "@/components/menus/filters/filterset/invasion/InvasionFilterset.svelte";
	import MaxBattleFilterset from "@/components/menus/filters/filterset/maxBattle/MaxBattleFilterset.svelte";
	import { isSearchViewActive } from "@/lib/features/activeSearch.svelte.js";
	import ActiveSearchView from "@/components/ui/search/ActiveSearchView.svelte";
	import { isOnMap } from "@/lib/utils/getMapPath";
	import ErrorPageWebGl from "@/components/ui/ErrorPageWebGl.svelte";
	import MapMain from "@/components/map/MapMain.svelte";
	import MapMenuUi from "@/components/ui/MapMenuUi.svelte";
	import type * as maplibre from "maplibre-gl";
	import { watch } from "runed";
	import { onDestroy } from "svelte";

	let map: maplibre.Map | undefined = $state(undefined);
	let filterHint = $state(false);
	let hintTimer: ReturnType<typeof setTimeout> | undefined;
	const onboarding = $derived(
		getConfig().general.onboarding !== false &&
			!getUserSettings().onboardingCompleted &&
			!getOpenedMenu() &&
			!getCurrentSelectedData()
	);
	const showControls = $derived(!isSearchViewActive() && !onboarding);

	onDestroy(() => clearTimeout(hintTimer));

	watch(
		() => [getCurrentSelectedData(), isMenuSidebar()],
		([selected, sidebar]) => {
			// When opening a popup on mobile while in a menu, close the menu
			if (selected && !sidebar) {
				closeMenu();
			}
		}
	);

	const errorHref = getConfig().general.customHome ? "/" : "";
</script>

{#if !isOnMap()}
	<Home />
{:else if !isWebglSupported()}
	<ErrorPageWebGl />
{:else if hasLoadedFeature(LoadedFeature.SUPPORTED_FEATURES) && isSupportedFeature("showFullscreenLogin")}
	<ErrorPage error={m.discord_block_title()} description={m.discord_block_desc()} href={errorHref}>
		{#snippet extraButtons()}
			<Button onclick={() => startLogin()}>
				<DiscordIcon class="w-3.5 shrink-0" />
				<span>{m.discord_block_button()}</span>
			</Button>
		{/snippet}
	</ErrorPage>
{:else}
	<PokemonFilterset />
	<QuestFilterset />
	<RaidFilterset />
	<InvasionFilterset />
	<MaxBattleFilterset />

	{#if onboarding && !getIsLoading()}
		<Onboarding
			onfinish={() => {
				getUserSettings().onboardingCompleted = true;
				updateUserSettings();
				filterHint = true;
				clearTimeout(hintTimer);
				hintTimer = setTimeout(() => (filterHint = false), 15_000);
			}}
		/>
	{/if}

	{#if isSearchViewActive()}
		<div
			class="fixed z-50 top-safe-inset-top pl-safe-inset-left pr-safe-inset-right w-full pointer-events-none"
		>
			<ActiveSearchView />
		</div>
	{/if}

	<MapMenuUi>
		{#snippet desktopLeft()}
			{#if getOpenedMenu()}
				<DesktopMenu />
			{/if}
			{#if showControls}
				<BottomNav bind:filterHint />
			{/if}
		{/snippet}
		{#snippet desktopRight()}
			<div class="mb-auto mx-2 flex flex-col items-end gap-2">
				<WeatherOverview />
				<DataLimitNotice />
			</div>
			<div class="flex">
				{#if showControls}
					<Fabs {map} allowFollow={true} />
				{/if}
			</div>
		{/snippet}
		{#snippet desktopRightSidebar()}
			<PopupContainer alwaysExpanded={true} />
		{/snippet}

		{#snippet mobileTop()}
			<div
				class="fixed top-safe-inset-top z-10 flex flex-col gap-2"
				class:right-safe-inset-right={!isUiLeft() || isMenuSidebar()}
				class:left-safe-inset-left={isUiLeft() && !isMenuSidebar()}
				class:items-end={!isUiLeft() || isMenuSidebar()}
				class:items-start={isUiLeft() && !isMenuSidebar()}
			>
				<DataLimitNotice />
				<WeatherOverview />
			</div>
		{/snippet}
		{#snippet mobileBottom()}
			{#if showControls && getOpenedMenu() !== Menu.SCOUT}
				<Fabs {map} allowFollow={true} />
			{/if}
			{#if !getOpenedMenu()}
				<PopupContainer />
			{/if}
			{#if showControls}
				<BottomNav bind:filterHint />
			{/if}
		{/snippet}
	</MapMenuUi>

	{#if !isInitialCenterPending()}
		<MapMain bind:map />
	{/if}
{/if}
