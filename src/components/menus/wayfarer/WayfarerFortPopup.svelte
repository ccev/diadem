<script module lang="ts">
	import { MapObjectType, type MapData } from "@/lib/mapObjects/mapObjectTypes";
	import type { GymData } from "@/lib/types/mapObjectData/gym";
	import type { PokestopData } from "@/lib/types/mapObjectData/pokestop";
	import { getIconGym, getIconPokestop } from "@/lib/services/uicons.svelte";
	import { getShareTitle } from "@/lib/features/shareTexts";
	import { formattedCoordinates } from "@/lib/features/location.svelte";
	import { getMapsUrl } from "@/lib/utils/mapUrl";
	import { Coords } from "@/lib/utils/coordinates";
	import { copyToClipboard, hasClipboardWrite } from "@/lib/utils/device";
	import { Copy, Navigation } from "@lucide/svelte";
	import { m } from "@/lib/paraglide/messages";
	import type { MapObjectPopupProps } from "@/components/ui/popups/common/PopupBaseStatic.svelte";
	import AboutFort from "@/components/ui/popups/common/AboutFort.svelte";
	import FortImage from "@/components/ui/popups/common/FortImage.svelte";
	import PopupButton from "@/components/ui/popups/common/PopupButton.svelte";

	export function getWayfarerFortPopupProps(data: MapData): MapObjectPopupProps | undefined {
		if (data.type !== MapObjectType.GYM && data.type !== MapObjectType.POKESTOP) return;

		const isGym = data.type === MapObjectType.GYM;
		const fallbackTitle = isGym ? m.unknown_gym() : m.unknown_pokestop();
		return {
			type: isGym ? m.pogo_gym() : m.pogo_pokestop(),
			title: data.name || fallbackTitle,
			image,
			main,
			actions,
			canShare: false
		};
	}
</script>

{#snippet image(mapData: MapData)}
	{@const data = mapData as GymData | PokestopData}
	{@const isGym = data.type === MapObjectType.GYM}
	{@const defaultName = isGym ? m.pogo_gym() : m.pogo_pokestop()}
	<FortImage
		alt={data.name || defaultName}
		fortUrl={data.url}
		fortIcon={isGym ? getIconGym(data) : getIconPokestop(data)}
		images={data.images}
	/>
{/snippet}

{#snippet actions(data: MapData)}
	{@const coords = new Coords(data.lat, data.lon)}
	<div class="flex flex-wrap gap-2 px-4 pb-2 *:flex-1">
		<PopupButton
			variant="default"
			Icon={Navigation}
			label={m.popup_navigate()}
			tag="a"
			href={getMapsUrl(coords, getShareTitle(data))}
			target="_blank"
		/>
		<PopupButton
			Icon={Copy}
			label={m.context_menu_copy_coordinates()}
			disabled={!hasClipboardWrite()}
			onclick={() => copyToClipboard(formattedCoordinates(data))}
		/>
	</div>
{/snippet}

{#snippet main(data: MapData)}
	<AboutFort fort={data as GymData | PokestopData} showWayfarerLink={false} />
{/snippet}
