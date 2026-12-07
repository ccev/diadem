<script module lang="ts">
	import { openModal } from "$lib/ui/modal.svelte";
	import { rememberPopupBaseDrawerExpandedSnapPoint } from "$lib/ui/popupDrawer.svelte";
	import type { FortImage } from "@/lib/mapObjects/mapObjectTypes";

	type FortGalleryInput = {
		alt: string;
		coverUrl: string;
		images?: readonly FortImage[];
	};

	type GalleryPhoto = {
		image_id?: string;
		image_url: string;
		num_votes_niantic_wide?: number;
	};

	let gallery: { alt: string; photos: GalleryPhoto[] } | undefined = $state(undefined);
	let selectedPhotoIndex = $state(0);

	export function openFortDetailsModal({ alt, coverUrl, images }: FortGalleryInput) {
		rememberPopupBaseDrawerExpandedSnapPoint();

		const photos = [...(images ?? [])];
		const coverIndex = photos.findIndex((photo) => photo.image_url === coverUrl);
		let cover: GalleryPhoto = { image_url: coverUrl };
		if (coverIndex !== -1) {
			cover = photos[coverIndex];
			photos.splice(coverIndex, 1);
		}
		photos.sort((first, second) => second.num_votes_niantic_wide - first.num_votes_niantic_wide);

		gallery = { alt, photos: [cover, ...photos] };
		selectedPhotoIndex = 0;
		openModal("fortDetails");
	}
</script>

<script lang="ts">
	import Card from "@/components/ui/Card.svelte";
	import CloseButton from "@/components/ui/CloseButton.svelte";
	import Modal from "@/components/ui/modal/Modal.svelte";
	import { m } from "@/lib/paraglide/messages";
	import { formatNumber } from "@/lib/utils/numberFormat";
	import { ThumbsUp } from "@lucide/svelte";
	import { Dialog } from "bits-ui";
	import { closeModal } from "$lib/ui/modal.svelte";
	import { onDestroy } from "svelte";
	import {
		clearPopupBaseDrawerExpandedSnapPointRestore,
		restorePopupBaseDrawerExpandedSnapPoint
	} from "$lib/ui/popupDrawer.svelte";

	let restoreDrawerSnapPointInterval: ReturnType<typeof setInterval> | undefined;
	const selectedPhoto = $derived(gallery?.photos[selectedPhotoIndex]);

	function restoreExpandedDrawerSnapPoint() {
		clearInterval(restoreDrawerSnapPointInterval);
		restorePopupBaseDrawerExpandedSnapPoint();
		requestAnimationFrame(restorePopupBaseDrawerExpandedSnapPoint);
		restoreDrawerSnapPointInterval = setInterval(restorePopupBaseDrawerExpandedSnapPoint, 50);
		window.setTimeout(() => {
			restorePopupBaseDrawerExpandedSnapPoint();
			clearInterval(restoreDrawerSnapPointInterval);
			restoreDrawerSnapPointInterval = undefined;
			clearPopupBaseDrawerExpandedSnapPointRestore();
		}, 1500);
	}

	function closeFortDetails() {
		closeModal("fortDetails");
		restoreExpandedDrawerSnapPoint();
	}

	onDestroy(() => clearInterval(restoreDrawerSnapPointInterval));
</script>

<Modal
	modalType="fortDetails"
	onopenchange={(open) => {
		if (!open) restoreExpandedDrawerSnapPoint();
	}}
	class="z-60 h-[min(37rem,calc(var(--native-viewport-height,100dvh)_-_6rem))] w-xl"
>
	<Dialog.Title class="sr-only">{m.view_photos()}</Dialog.Title>
	{#if gallery && selectedPhoto}
		{@const alt =
			selectedPhotoIndex === 0
				? gallery.alt
				: m.fort_photo_number({ number: selectedPhotoIndex + 1 })}
		<Card class="relative flex size-full flex-col overflow-hidden rounded-md! shadow-none!">
			<div class="absolute top-0 right-0 z-10 m-2 p-1">
				<CloseButton
					class="bg-neutral-800/90! text-white rounded-full! border-none! hover:bg-neutral-800 active:bg-neutral-800"
					onclick={closeFortDetails}
					variant=""
				/>
			</div>

			<img
				class="min-h-0 w-full flex-1 object-contain"
				src={selectedPhoto.image_url || gallery.photos[0].image_url}
				{alt}
			/>

			{#if gallery.photos.some((photo) => photo.image_id !== undefined)}
				<div class="flex w-full shrink-0 snap-x gap-2 overflow-x-auto p-2 touch-pan-x">
					{#each gallery.photos as photo, index (photo.image_id ?? photo.image_url)}
						{@const label = m.fort_photo_number({ number: index + 1 })}
						{@const votes = photo.num_votes_niantic_wide}
						{@const likes = votes === undefined ? undefined : formatNumber(votes)}
						<button
							type="button"
							class="relative size-20 shrink-0 snap-start cursor-pointer overflow-hidden rounded-md border-2 border-transparent aria-pressed:border-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
							aria-pressed={index === selectedPhotoIndex}
							aria-label={likes === undefined ? label : `${label}, ${m.total_likes()}: ${likes}`}
							onclick={() => (selectedPhotoIndex = index)}
						>
							<img src={photo.image_url} alt="" class="size-full object-cover" loading="lazy" />
							{#if likes !== undefined}
								<span
									class="absolute right-1 bottom-1 flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.1 text-sm font-medium text-white"
								>
									<ThumbsUp class="size-3" />
									{likes}
								</span>
							{/if}
						</button>
					{/each}
				</div>
			{/if}
		</Card>
	{/if}
</Modal>
