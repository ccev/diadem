<script lang="ts">
	import { Command } from "bits-ui";
	import { Check, Locate, LocateFixed, MapPin, Search, X } from "@lucide/svelte";
	import { onClickOutside } from "runed";
	import { flushSync, onDestroy } from "svelte";
	import { on } from "svelte/events";
	import Button from "@/components/ui/input/Button.svelte";
	import Separator from "@/components/ui/Separator.svelte";
	import MainSearchResults from "@/components/ui/search/MainSearchResults.svelte";
	import SearchMenu from "@/components/ui/search/Search.svelte";
	import {
		getIsFetchingLocation,
		getIsLocateFollowing,
		setIsLocateFollowing,
		updateLocation
	} from "@/lib/map/geolocate.svelte";
	import { getMap } from "@/lib/map/map.svelte";
	import { m } from "@/lib/paraglide/messages";
	import {
		getCurrentSearchQuery,
		getCurrentSearchResults,
		getIsSearchingAddress,
		initSearch,
		openSearchModal,
		search,
		SearchableType,
		type SearchOptions,
		setCurrentSearchQuery,
		setIsSearchingAddress
	} from "@/lib/services/search.svelte";
	import { isSupportedFeature } from "@/lib/services/supportedFeatures";
	import { hasFeatureAnywhere } from "@/lib/services/user/checkPerm";
	import { getUserDetails } from "@/lib/services/user/userDetails.svelte";
	import { closeSearchModal, isOpenModal } from "@/lib/ui/modal.svelte";
	import { isMenuSidebar } from "@/lib/utils/device";
	import { Features } from "@/lib/utils/features";

	const canSearch =
		hasFeatureAnywhere(getUserDetails().permissions, Features.SEARCH) &&
		(isSupportedFeature("koji") || isSupportedFeature("geocoding"));
	const options: SearchOptions = {
		types: [SearchableType.AREA, SearchableType.ADDRESS],
		showRecents: false,
		resultSnippet: locationResults,
		textSearchHint: m.search_hint_coverage(),
		textNoResults: m.search_no_results_generic()
	};
	let selected = $state("");
	let searchInput = $state<HTMLInputElement | null>(null);
	let desktopSearch = $state<HTMLDivElement | null>(null);

	if (canSearch) initSearch(options);

	function setQuery(query: string) {
		selected = "";
		setCurrentSearchQuery(query);
		setIsSearchingAddress(false);
		if (query) search(query, true, options);
	}

	onClickOutside(
		() => desktopSearch,
		() => {
			if (getCurrentSearchQuery()) setQuery("");
		}
	);

	// Keep the list inside Command for keyboard navigation, above the dialog's scroll region.
	function positionResults(panel: HTMLElement) {
		if (!desktopSearch) return;
		const anchor = desktopSearch;
		function align() {
			const { bottom, left, width } = anchor.getBoundingClientRect();
			const top = bottom + 4;
			panel.style.left = `${left}px`;
			panel.style.top = `${top}px`;
			panel.style.width = `${width}px`;
			// Leave one result row clear at the bottom of the viewport.
			panel.style.maxHeight = `calc(100dvh - (${top}px + 2rem + env(safe-area-inset-bottom)))`;
		}
		align();
		panel.showPopover();
		const stopResize = on(window, "resize", align);
		const stopScroll = on(window, "scroll", align, { capture: true });
		return () => {
			stopResize();
			stopScroll();
		};
	}

	onDestroy(() => setQuery(""));
</script>

{#snippet locationResults(results: ReturnType<typeof getCurrentSearchResults>)}
	<MainSearchResults
		{results}
		onLocationSelect={(name) => {
			setIsLocateFollowing(false);
			if (isOpenModal("search")) closeSearchModal();
			else setQuery("");
			selected = name;
		}}
	/>
{/snippet}

<Button
	variant="secondary"
	class="w-full gap-2 h-12"
	disabled={!getMap()}
	aria-pressed={getIsLocateFollowing()}
	onclick={() => {
		setQuery("");
		updateLocation(getMap(), true, false);
	}}
>
	{#if getIsFetchingLocation()}
		<Locate class="size-5 animate-pulse" />
	{:else if getIsLocateFollowing()}
		<LocateFixed class="size-5" />
	{:else}
		<Locate class="size-5" />
	{/if}
	{m.use_my_location()}
</Button>

{#if canSearch}
	<Separator class="my-3" text={m.or()} />
	{#if !isMenuSidebar() || isOpenModal("search")}
		<Button
			variant="outline"
			size=""
			class="h-12 w-full justify-start! gap-2! rounded-md px-3 font-normal! text-muted-foreground"
			aria-haspopup="dialog"
			disabled={!getMap()}
			onclick={() => {
				flushSync(() => openSearchModal(options, getMap()));
				searchInput?.focus({ preventScroll: true });
			}}
		>
			<Search class="size-4 shrink-0" />
			<span class="truncate">{m.search_for_a_place()}</span>
		</Button>
		<SearchMenu
			searchOptions={options}
			placeholder={m.search_for_a_place()}
			bind:input={searchInput}
		/>
	{:else}
		<Command.Root
			shouldFilter={false}
			bind:ref={desktopSearch}
			onkeydowncapture={(event) => {
				if (getCurrentSearchQuery() && (event.key === "Escape" || event.key === "Tab")) {
					if (event.key === "Escape") event.stopPropagation();
					setQuery("");
				}
			}}
		>
			<div
				class="flex h-12 items-center gap-2 rounded-md border border-input bg-background px-3 focus-within:ring-2 focus-within:ring-ring"
			>
				<Search class="size-4 shrink-0 text-muted-foreground" />
				<Command.Input
					bind:value={getCurrentSearchQuery, setQuery}
					disabled={!getMap()}
					placeholder={m.search_for_a_place()}
					aria-label={m.search_for_a_place()}
					autocomplete="off"
					spellcheck="false"
					class="h-full w-full min-w-0 bg-transparent text-base placeholder:text-sm placeholder:text-muted-foreground outline-hidden sm:text-sm"
				/>
				{#if getCurrentSearchQuery()}
					<Button
						variant="ghost"
						size=""
						class="rounded-md p-1"
						aria-label={m.close()}
						onclick={() => setQuery("")}
					>
						<X class="size-4" />
					</Button>
				{/if}
			</div>
			{#if getCurrentSearchQuery()}
				<Command.List
					popover="manual"
					{@attach positionResults}
					class="fixed inset-auto m-0 overflow-y-auto overscroll-contain rounded-md border bg-card p-1 text-card-foreground shadow-popover"
				>
					<Command.Viewport>
						{@render locationResults(getCurrentSearchResults())}
						{#if getIsSearchingAddress()}
							<div class="flex items-center gap-2 px-2 py-2 text-sm text-muted-foreground">
								<MapPin class="size-4 animate-pulse" />
								{m.searching_for_addresses()}
							</div>
						{:else if !getCurrentSearchResults().length}
							<p class="px-2 py-2 text-sm text-muted-foreground">{m.search_no_results_generic()}</p>
						{/if}
					</Command.Viewport>
				</Command.List>
			{/if}
		</Command.Root>
	{/if}
	{#if selected}
		<p
			class="inset-x-0 top-full mt-3 flex min-h-11 w-full items-center gap-2.5 rounded-md border border-primary/15 bg-primary/5 px-3 py-2 text-left text-sm font-semibold"
			class:absolute={isMenuSidebar()}
			role="status"
		>
			<Check class="size-6 shrink-0 rounded-full bg-primary p-1 text-primary-foreground" />
			<span class="line-clamp-2 min-w-0 wrap-anywhere" title={selected}>{selected}</span>
		</p>
	{/if}
{/if}
