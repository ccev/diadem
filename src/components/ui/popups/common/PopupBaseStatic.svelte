<script module lang="ts">
	import type { Snippet } from "svelte";
	import type { MapData } from "$lib/mapObjects/mapObjectTypes";
	import { useMetadata } from "$lib/ui/metadata.svelte";

	export type MapObjectPopupProps = {
		type?: string;
		title: string;
		image: Snippet<[MapData]>;
		overview?: Snippet<[MapData]>;
		main?: Snippet<[MapData]>;
		actions?: Snippet<[MapData]> | false;
		canShare?: boolean;
	};
</script>

<script lang="ts">
	import * as m from "$lib/paraglide/messages";
	import PopupButtons from "@/components/ui/popups/common/PopupButtons.svelte";
	import {
		backupShareUrl,
		canNativeShare,
		copyToClipboard,
		hasClipboardWrite
	} from "$lib/utils/device";
	import Button from "@/components/ui/input/Button.svelte";
	import { Copy, Navigation, Share2, X } from "@lucide/svelte";
	import { getRootOrigin } from "$lib/native/runtime";
	import { getCurrentPath } from "$lib/mapObjects/interact";
	import { getLocale } from "$lib/paraglide/runtime";
	import { getMapsUrl } from "$lib/utils/mapUrl";
	import { Coords } from "$lib/utils/coordinates";
	import { getShareTitle } from "$lib/features/shareTexts";
	import PopupButton from "@/components/ui/popups/common/PopupButton.svelte";

	let {
		props,
		data,
		onlyShowNavigationButton,
		onclose
	}: {
		data: MapData | undefined;
		props: MapObjectPopupProps | undefined;
		onlyShowNavigationButton: boolean;
		onclose: () => void;
	} = $props();

	const coords = $derived(new Coords(data?.lat ?? 0, data?.lon ?? 0));
	const showTypeLabel = $derived(Boolean(props?.type));
	const showShare = $derived(props?.canShare ?? true);
	const showActions = $derived(props?.actions !== false);

	useMetadata(() => ({ title: props?.title }));

	function getShareUrl() {
		const path = getCurrentPath({ data });
		const separator = path.includes("?") ? "&" : "?";
		return `${getRootOrigin()}${path}${separator}lang=${getLocale()}`;
	}
</script>

<div
	class="relative flex shrink-0 gap-6 px-4"
	class:pr-24={showShare}
	class:pr-14={!showShare}
	class:min-h-11={!showTypeLabel}
	class:items-center={!showTypeLabel}
	class:pt-2={!showTypeLabel}
>
	{#if props && data}
		{@render props.image(data)}
		<div class="min-w-0">
			{#if showTypeLabel}
				<p class="text-muted-foreground text-sm font-medium">
					{props.type}
				</p>
			{/if}
			<h1 class="line-clamp-2 break-words text-xl font-semibold">
				{props.title}
			</h1>
		</div>
	{/if}

	<div class="absolute right-2 top-2 flex gap-3">
		{#if showShare && canNativeShare({ url: getShareUrl() })}
			<Button
				variant="ghost"
				size=""
				class="rounded-full p-2 size-9 bg-accent/50"
				title={m.popup_share()}
				onclick={() => backupShareUrl(getShareUrl())}
			>
				<Share2 class="size-3.5" />
			</Button>
		{:else if showShare && hasClipboardWrite()}
			<Button
				variant="ghost"
				size=""
				class="rounded-full p-2 size-9 bg-accent/50"
				title={m.copy_link()}
				onclick={() => copyToClipboard(getShareUrl())}
			>
				<Copy class="size-3.5" />
			</Button>
		{/if}

		<Button
			variant="ghost"
			size=""
			class="rounded-full p-2 size-9 bg-accent/50"
			title={m.close()}
			onclick={onclose}
		>
			<X class="size-4.5" />
		</Button>
	</div>
</div>

{#if props?.overview && data}
	<div class="w-full shrink-0">
		<div class="overflow-x-auto flex *:shrink-0 gap-2 px-4 has-[*]:mt-4 touch-pan-x">
			{@render props.overview(data)}
		</div>
	</div>
{/if}

<div class="shrink-0" class:mt-5={showActions} data-popup-initial-snap-point-end>
	{#if showActions}
		{#if props?.actions && data}
			{@render props.actions(data)}
		{:else if onlyShowNavigationButton}
			<div class="px-4">
				<PopupButton
					class="w-full"
					variant="default"
					Icon={Navigation}
					label={m.popup_navigate()}
					tag="a"
					href={getMapsUrl(coords, getShareTitle(data))}
					target="_blank"
				/>
			</div>
		{:else if data}
			<PopupButtons lat={coords.lat} lon={coords.lon} {data} />
		{/if}
	{/if}
</div>

{#if props?.main && data}
	<div class="min-h-0 px-4 pt-2 mt-2 pb-6 space-y-7 overflow-y-auto">
		{@render props.main(data)}
	</div>
{/if}
