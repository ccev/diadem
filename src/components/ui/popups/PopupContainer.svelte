<script lang="ts">
	import { fly } from "svelte/transition";
	import { getCurrentSelectedData } from "@/lib/mapObjects/currentSelectedState.svelte";
	import type { MapData } from "@/lib/mapObjects/mapObjectTypes";
	import { closePopup } from "@/lib/mapObjects/interact";
	import PopupBaseDrawer from "@/components/ui/popups/common/PopupBaseDrawer.svelte";
	import { watch } from "runed";
	import PopupBaseStatic, {
		type MapObjectPopupProps
	} from "@/components/ui/popups/common/PopupBaseStatic.svelte";
	import { getPopupProps } from "@/lib/ui/popupProps";
	import { isAllowedTwoSidebars } from "$lib/utils/device";
	import { closeMenu } from "$lib/ui/menus.svelte";
	import { isSearchViewActive } from "$lib/features/activeSearch.svelte";
	import {
		centerRequestedMapObjectIfPopupCovers,
		getPopupVisibilityRequest,
		setPopupOcclusion,
		type PopupVisibilityRequest
	} from "$lib/mapObjects/popupVisibility.svelte";

	let {
		alwaysExpanded = false,
		data: selectedData,
		resolveProps = getPopupProps,
		onclose = closePopup
	}: {
		alwaysExpanded?: boolean;
		data?: MapData | null;
		resolveProps?: (data: MapData) => MapObjectPopupProps | undefined;
		onclose?: () => void;
	} = $props();

	const data = $derived(selectedData === undefined ? getCurrentSelectedData() : selectedData);
	const selectedProps = $derived(data ? resolveProps(data) : undefined);
	const open = $derived(selectedProps !== undefined);
	let snapshotData: MapData | undefined = $state(undefined);
	let popupWidth = 0;
	let pendingVisibilityRequest: PopupVisibilityRequest | undefined;

	function checkPopupVisibility() {
		if (!pendingVisibilityRequest || !popupWidth) return;

		const request = pendingVisibilityRequest;
		pendingVisibilityRequest = undefined;
		centerRequestedMapObjectIfPopupCovers(request, { width: popupWidth });
	}

	function updatePopupWidth(width: number | undefined) {
		popupWidth = width ?? 0;
		setPopupOcclusion(popupWidth ? { width: popupWidth } : undefined);
		checkPopupVisibility();
	}

	watch(
		() => getPopupVisibilityRequest(),
		(request) => {
			pendingVisibilityRequest = alwaysExpanded ? request : undefined;
			checkPopupVisibility();
		}
	);

	watch(
		() => data,
		(data) => {
			if (!data || !open) {
				setPopupOcclusion(undefined);
				return;
			}

			if (!isAllowedTwoSidebars()) closeMenu();
			snapshotData = $state.snapshot(data);
		}
	);

	const popupData = $derived(data ?? snapshotData);
	const popupProps = $derived.by(() => {
		if (data) return selectedProps;
		if (snapshotData) return resolveProps(snapshotData);
	});
</script>

{#if alwaysExpanded}
	{#if open}
		<div
			bind:offsetWidth={null, updatePopupWidth}
			class="h-full min-w-80 max-w-110 basis-110 shrink grow-0"
			transition:fly={{ duration: 130, x: 120 }}
			class:pt-18={isSearchViewActive()}
		>
			<div
				class="z-10 h-full relative overflow-y-auto rounded-l-xl border border-border bg-card pt-6 pointer-events-auto"
			>
				<PopupBaseStatic
					data={popupData}
					props={popupProps}
					{onclose}
					onlyShowNavigationButton={false}
				/>
			</div>
		</div>
	{/if}
{:else}
	<PopupBaseDrawer {open} data={popupData} props={popupProps} {onclose} />
{/if}
