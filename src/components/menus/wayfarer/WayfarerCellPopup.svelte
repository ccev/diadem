<script module lang="ts">
	import { getFortCoverPhotoUrl, type MapData } from "@/lib/mapObjects/mapObjectTypes";
	import {
		getPokestopsRequiredForNewGym,
		getWayfarerCellHighlight,
		openWayfarerFort,
		type WayfarerCellData
	} from "@/lib/features/wayfarerMap.svelte";
	import type { MapObjectPopupProps } from "@/components/ui/popups/common/PopupBaseStatic.svelte";
	import Button from "@/components/ui/input/Button.svelte";
	import ImagePopup from "@/components/ui/popups/common/ImagePopup.svelte";
	import IconValue from "@/components/ui/popups/common/IconValue.svelte";
	import StatsMainCard from "@/components/ui/popups/common/StatsMainCard.svelte";
	import StatsMainCardEntry from "@/components/ui/popups/common/StatsMainCardEntry.svelte";
	import TitledMainSection from "@/components/ui/popups/common/TitledMainSection.svelte";
	import { getIconPokestop } from "@/lib/services/uicons.svelte";
	import { formatNumber } from "@/lib/utils/numberFormat";
	import {
		ArrowRight,
		Circle,
		CircleFadingArrowUp,
		Diamond,
		ThumbsUp,
		TriangleAlert
	} from "@lucide/svelte";
	import type { Map } from "maplibre-gl";
	import { m } from "@/lib/paraglide/messages";

	export { nextGymCards };

	export function getWayfarerCellPopupProps(
		main: MapObjectPopupProps["main"]
	): MapObjectPopupProps {
		return {
			title: m.wayfarer_cell_title(),
			image,
			overview,
			main,
			actions: false,
			canShare: false
		};
	}
</script>

{#snippet image(data: MapData)}
	{@const { fortCount, gymCount } = data as WayfarerCellData}
	{@const highlight = getWayfarerCellHighlight(fortCount, gymCount)}
	{@const fillColor = highlight ? `var(--wayfarer-l14-fill-${highlight})` : "transparent"}
	{@const strokeColor = highlight
		? `var(--wayfarer-l14-stroke-${highlight})`
		: "var(--wayfarer-l14-stroke)"}
	<div
		class="size-9 shrink-0 -skew-2 border-3"
		style:background-color={fillColor}
		style:border-color={strokeColor}
	></div>
{/snippet}

{#snippet overview(data: MapData)}
	{@const { fortCount, gymCount } = data as WayfarerCellData}
	{@const pokestopCount = fortCount - gymCount}
	<StatsMainCard class="w-full">
		{#if gymCount >= 3}
			<IconValue Icon={TriangleAlert}>
				{m.wayfarer_gym_limit_reached()}
			</IconValue>
		{:else}
			{@const pokestopsRequired = getPokestopsRequiredForNewGym(fortCount, gymCount)}
			<div class="space-y-1">
				<p class="text-3xl leading-none font-semibold tabular-nums">
					{formatNumber(pokestopsRequired)}
				</p>
				<p class="text-muted-foreground">
					{#if pokestopsRequired === 1}
						{m.wayfarer_pokestop_required_for_gym()}
					{:else}
						{m.wayfarer_pokestops_required_for_gym()}
					{/if}
				</p>
			</div>
		{/if}

		<hr class="border-border" />
		<StatsMainCardEntry
			Icon={Circle}
			class="[&_svg]:fill-(--wayfarer-fort-pokestop) [&_svg]:stroke-(--wayfarer-fort-pokestop-stroke)"
			name={m.wayfarer_pokestops_count()}
			value={formatNumber(pokestopCount)}
		/>
		<StatsMainCardEntry
			Icon={Diamond}
			class="[&_svg]:fill-(--wayfarer-fort-gym) [&_svg]:stroke-(--wayfarer-fort-gym-stroke)"
			name={m.wayfarer_gyms_count()}
			value={formatNumber(gymCount)}
		/>
	</StatsMainCard>
{/snippet}

{#snippet nextGymCards(data: MapData, map: Map | undefined)}
	{@const { nextGyms } = data as WayfarerCellData}
	{#if nextGyms.length}
		{@const pokestopIcon = getIconPokestop({})}
		<TitledMainSection Icon={CircleFadingArrowUp} title={m.wayfarer_next_gyms()}>
			<div class="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 touch-pan-x">
				{#each nextGyms as { fort, score } (fort.id)}
					{@const name = fort.name || m.unknown_pokestop()}
					<Button
						type="button"
						variant=""
						size=""
						class="w-64 max-w-full shrink-0 justify-start! gap-3! rounded-lg border border-border bg-accent p-4 text-left whitespace-normal! text-accent-foreground hover:bg-accent-highlight active:bg-accent-highlight"
						onclick={() => map && openWayfarerFort(fort, map)}
					>
						<ImagePopup
							src={getFortCoverPhotoUrl(fort.url, fort.images) ?? pokestopIcon}
							alt=""
							class="size-14 shrink-0 rounded-full object-cover"
						/>
						<span class="min-w-0 text-base font-normal">
							<span class="line-clamp-2 wrap-break-word font-semibold">{name}</span>
							<span class="flex items-center gap-1.5 text-muted-foreground">
								<ThumbsUp class="size-3.5 shrink-0" />
								{formatNumber(score)}
							</span>
						</span>
						<ArrowRight class="ml-auto size-4 shrink-0 text-muted-foreground" />
					</Button>
				{/each}
			</div>
		</TitledMainSection>
	{/if}
{/snippet}
