<script lang="ts">
	import { ArrowRight, X } from "@lucide/svelte";
	import { Dialog } from "bits-ui";
	import { prefersReducedMotion } from "svelte/motion";
	import { fly } from "svelte/transition";
	import DynamaxIcon from "@/components/icons/DynamaxIcon.svelte";
	import GymIcon from "@/components/icons/GymIcon.svelte";
	import PokestopIcon from "@/components/icons/PokestopIcon.svelte";
	import WildIcon from "@/components/icons/WildIcon.svelte";
	import Button from "@/components/ui/input/Button.svelte";
	import Switch from "@/components/ui/input/Switch.svelte";
	import { setFilterEnabled } from "@/lib/features/filters/filterControls";
	import { MapObjectType } from "@/lib/mapObjects/mapObjectTypes";
	import { m } from "@/lib/paraglide/messages";
	import { hasAnyFeatureAnywhere } from "@/lib/services/user/checkPerm";
	import { getUserDetails } from "@/lib/services/user/userDetails.svelte";
	import { getUserSettings } from "@/lib/services/userSettings.svelte";
	import { isMenuSidebar } from "@/lib/utils/device";
	import { featureFamily } from "@/lib/utils/features";
	import OnboardingPosition from "./OnboardingPosition.svelte";

	let { onfinish }: { onfinish: () => void } = $props();

	const filters = $derived(getUserSettings().filters);
	const permissions = getUserDetails().permissions;
	const categories = (
		[
			{
				type: MapObjectType.POKEMON,
				name: m.pogo_pokemon(),
				Icon: WildIcon,
				color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
			},
			{
				type: MapObjectType.POKESTOP,
				name: m.pogo_pokestops(),
				Icon: PokestopIcon,
				color: "bg-sky-500/10 text-sky-600 dark:text-sky-400"
			},
			{
				type: MapObjectType.GYM,
				name: m.pogo_gyms(),
				Icon: GymIcon,
				color: "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400"
			},
			{
				type: MapObjectType.STATION,
				name: m.pogo_stations(),
				Icon: DynamaxIcon,
				color: "bg-purple-500/10 text-purple-600 dark:text-purple-400"
			}
		] as const
	).filter(({ type }) => hasAnyFeatureAnywhere(permissions, featureFamily[type]));

	let step = $state<"categories" | "position">(categories.length ? "categories" : "position");
	const duration = $derived(prefersReducedMotion.current ? 0 : 100);
</script>

{#snippet content()}
	<div class="flex shrink-0 items-center gap-2 px-4 sm:px-5">
		<Dialog.Title
			class="min-w-0 flex-1 text-lg font-bold tracking-tight sm:text-xl"
			aria-live="polite"
		>
			{#if step === "position"}
				{m.onboarding_position()}
			{:else}
				{m.onboarding_what_to_see()}
			{/if}
		</Dialog.Title>
		<Button
			variant="ghost"
			size=""
			class="size-9 shrink-0 rounded-full bg-accent/50"
			aria-label={m.close()}
			onclick={onfinish}
		>
			<X class="size-4.5" />
		</Button>
	</div>
	<div class="relative min-h-0 flex-1 overflow-hidden">
		{#if step === "categories"}
			<div
				class="absolute inset-0 flex flex-col gap-2 overflow-y-auto overscroll-contain px-4 py-3 sm:px-5 sm:py-4"
				transition:fly={{ x: -80, duration }}
			>
				{#each categories as { type, name, Icon, color } (type)}
					<Switch
						class="min-h-14 max-h-18 flex-1 gap-3! rounded-xl! border bg-background px-3 md:min-h-18 data-[state=checked]:border-primary/60 data-[state=checked]:bg-primary/5"
						checked={filters[type].enabled}
						onCheckedChange={(enabled) => setFilterEnabled(type, enabled)}
					>
						{#snippet label()}
							<span class="flex size-10 shrink-0 items-center justify-center rounded-full {color}">
								<Icon class="size-6" />
							</span>
							<span class="min-w-0 flex-1 text-base font-semibold">{name}</span>
						{/snippet}
					</Switch>
				{/each}
			</div>
		{/if}
		{#if step === "position"}
			<div
				class="absolute inset-0 flex flex-col overflow-y-auto overscroll-contain px-4 py-3 sm:px-5 sm:py-4"
				transition:fly={{ x: 80, duration }}
			>
				<div
					class="relative shrink-0"
					class:my-auto={isMenuSidebar()}
					class:mt-4={!isMenuSidebar()}
				>
					<OnboardingPosition />
				</div>
			</div>
		{/if}
	</div>
	<div
		class="flex shrink-0 items-center justify-between gap-3 border-t bg-card px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-5"
	>
		{#if step === "position" && categories.length}
			<Button
				variant="ghost"
				class="-ml-2 px-2 text-muted-foreground"
				onclick={() => (step = "categories")}
			>
				{m.back()}
			</Button>
		{:else}
			<Button variant="ghost" class="-ml-2 px-2 text-muted-foreground" onclick={onfinish}>
				{m.onboarding_skip()}
			</Button>
		{/if}
		<Button
			class="min-w-32 gap-2"
			onclick={() => {
				if (step === "position") onfinish();
				else step = "position";
			}}
		>
			{#if step === "position"}
				{m.go_to_map()}
			{:else}
				{m.continue()}
			{/if}
			<ArrowRight class="size-4" />
		</Button>
	</div>
{/snippet}

<Dialog.Root
	open
	onOpenChange={(open) => {
		if (!open) onfinish();
	}}
>
	<Dialog.Portal>
		{#if isMenuSidebar()}
			<Dialog.Overlay class="fixed inset-0 z-40 bg-black/10" />
			<Dialog.Content
				class="modal-content fixed left-1/2 z-50 flex h-[30rem] w-[28rem] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border bg-card pt-4 text-card-foreground shadow-lg outline-hidden"
				interactOutsideBehavior="ignore"
			>
				{@render content()}
			</Dialog.Content>
		{:else}
			<Dialog.Overlay class="fixed inset-0 z-20" />
			<div class="drawer-viewport flex items-end">
				<Dialog.Content
					class="pointer-events-auto flex h-[62%] w-full flex-col overflow-hidden rounded-t-xl border bg-card pt-4 text-card-foreground shadow-lg outline-hidden"
					interactOutsideBehavior="ignore"
				>
					{@render content()}
				</Dialog.Content>
			</div>
		{/if}
	</Dialog.Portal>
</Dialog.Root>
