<script lang="ts">
	import * as m from "$lib/paraglide/messages";
	import { openWayfarerMap } from "$lib/features/wayfarerMap.svelte";
	import { openFortDetailsModal } from "@/components/ui/popups/common/FortDetailsModal.svelte";
	import Button from "@/components/ui/input/Button.svelte";
	import BasicMainCard from "@/components/ui/popups/common/BasicMainCard.svelte";
	import ExpandableDescription from "@/components/ui/popups/common/ExpandableDescription.svelte";
	import IconValue from "@/components/ui/popups/common/IconValue.svelte";
	import StatsMainCard from "@/components/ui/popups/common/StatsMainCard.svelte";
	import StatsMainCardEntry from "@/components/ui/popups/common/StatsMainCardEntry.svelte";
	import TitledMainSection from "@/components/ui/popups/common/TitledMainSection.svelte";
	import UpdatedTimes from "@/components/ui/popups/common/UpdatedTimes.svelte";
	import { ArrowRight, BadgeEuro, Image, Info, ThumbsUp } from "@lucide/svelte";
	import {
		MapObjectType,
		getFortCoverPhotoUrl,
		getFortPhotoLikes
	} from "@/lib/mapObjects/mapObjectTypes";
	import type { GymData } from "@/lib/types/mapObjectData/gym";
	import type { PokestopData } from "@/lib/types/mapObjectData/pokestop";
	import { formatNumber } from "@/lib/utils/numberFormat";

	let {
		fort,
		showWayfarerLink = true
	}: {
		fort: GymData | PokestopData;
		showWayfarerLink?: boolean;
	} = $props();

	const { name, images } = $derived(fort);
	const { title, defaultName } = $derived(
		fort.type === MapObjectType.GYM
			? { title: m.about_this_gym(), defaultName: m.pogo_gym() }
			: { title: m.about_this_pokestop(), defaultName: m.pogo_pokestop() }
	);
	const coverUrl = $derived(getFortCoverPhotoUrl(fort.url, images));
	const created = $derived.by(() => {
		if (!images?.length) return;

		let oldestPhotoMs = Infinity;
		for (const photo of images) {
			oldestPhotoMs = Math.min(oldestPhotoMs, photo.creation_timestamp_ms);
		}
		return Math.floor(oldestPhotoMs / 1000);
	});
</script>

<TitledMainSection Icon={Info} {title}>
	{#if !fort.isRouteEndpoint}
		<BasicMainCard>
			{#if !name}
				<p class="-mb-2 text-muted-foreground">
					{m.unknown_details()}
				</p>
			{:else}
				<p class="mb-2 font-semibold">
					{name}
				</p>

				<ExpandableDescription description={fort.description} />
			{/if}

			{#if fort.sponsor_id || fort.partner_id}
				<IconValue class="mt-2" Icon={BadgeEuro}>
					{m.wayfarer_sponsored()}
				</IconValue>
			{/if}

			{#if coverUrl}
				{@const alt = m.cover_photo_of({ name: name ?? defaultName })}
				<div class="relative mt-2 h-28 w-full overflow-hidden rounded-md">
					<button
						type="button"
						class="absolute z-10 flex size-full items-center justify-center bg-black/50 backdrop-blur-[1px] cursor-pointer"
						onclick={() => openFortDetailsModal({ alt, coverUrl, images })}
					>
						<div class="rounded-md bg-neutral-800/90 px-4 py-2 text-neutral-50">
							{m.view_photos()}
						</div>
					</button>
					<img class="absolute size-full object-cover" {alt} src={coverUrl} />
				</div>
			{/if}

			{#if showWayfarerLink}
				<Button class="mt-3 mb-2 w-full" variant="link" onclick={openWayfarerMap}>
					{m.go_to_wayfarer_map()}
					<ArrowRight class="size-3.5" />
				</Button>
			{/if}
		</BasicMainCard>
	{/if}

	<StatsMainCard class="mt-4">
		{#if images}
			<StatsMainCardEntry
				Icon={Image}
				name={m.total_photos()}
				value={formatNumber(images.length)}
			/>
			<StatsMainCardEntry
				Icon={ThumbsUp}
				name={m.total_likes()}
				value={formatNumber(getFortPhotoLikes(images))}
			/>
		{/if}
		<UpdatedTimes
			updated={fort.updated}
			lastModified={fort.last_modified_timestamp}
			firstSeen={fort.first_seen_timestamp}
			{created}
		/>
	</StatsMainCard>
</TitledMainSection>
