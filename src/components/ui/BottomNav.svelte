<script lang="ts">
	import { CircleUserRound, PocketKnife, Settings2, X } from "@lucide/svelte";
	import Button from "@/components/ui/input/Button.svelte";
	import * as m from "@/lib/paraglide/messages";
	import { getUserDetails } from "@/lib/services/user/userDetails.svelte.js";
	import { closeMenu, getOpenedMenu, Menu, openMenu } from "@/lib/ui/menus.svelte.js";
	import { hasLoadedFeature, LoadedFeature } from "@/lib/services/initialLoad.svelte.js";
	import { fade } from "svelte/transition";
	import { Avatar } from "bits-ui";
	import { getConfig } from "@/lib/services/config/config";

	let { filterHint = $bindable(false) }: { filterHint?: boolean } = $props();

	function isSelected(type: Menu) {
		return type === getOpenedMenu();
	}

	function onNavigate(type: Menu) {
		filterHint = false;
		if (isSelected(type)) {
			closeMenu();
		} else {
			openMenu(type);
		}
	}

	const buttons: {
		text: string;
		icon: any;
		type: Menu;
	}[] = [];

	buttons.push({
		text: m.nav_filters(),
		icon: Settings2,
		type: Menu.FILTERS
	});

	if (getConfig().tools?.showToolsMenu) {
		buttons.push({
			text: m.nav_tools(),
			icon: PocketKnife,
			type: Menu.TOOLS
		});
	}

	buttons.push({
		text: m.nav_profile(),
		icon: CircleUserRound,
		type: Menu.PROFILE
	});
</script>

<div
	class="relative z-10 mx-2 min-w-0 shrink-0 text-sm pointer-events-auto"
	transition:fade={{ duration: 90 }}
>
	{#if filterHint}
		<div
			class="absolute bottom-full left-0 mb-3 flex w-max max-w-full items-center gap-1 rounded-lg bg-primary py-2 pl-3 pr-1 text-primary-foreground shadow-lg"
			out:fade={{ duration: 250 }}
		>
			<span
				class="absolute -bottom-1 size-2.5 rotate-45 bg-primary"
				style:left="calc({50 / buttons.length}% - 0.3125rem)"
			></span>
			<span role="status">{m.onboarding_filter_hint()}</span>
			<Button
				variant="ghost"
				size=""
				class="size-8 shrink-0 rounded-full"
				aria-label={m.close()}
				onclick={() => (filterHint = false)}
			>
				<X class="size-4" />
			</Button>
		</div>
	{/if}
	<div
		class="grid h-16 divide-x rounded-lg border bg-card text-card-foreground shadow-lg"
		style:grid-template-columns="repeat({buttons.length}, minmax(0, 1fr))"
	>
		{#each buttons as btn (btn.type)}
			{@const Icon = btn.icon}

			{#snippet icon()}
				<Icon size="20" />
			{/snippet}

			<Button
				variant="ghost"
				size=""
				class="min-w-21! flex px-2 pt-0.5 justify-center items-center flex-col text-sm bg-background hover:bg-accent hover:text-accent-foreground active:bg-accent active:text-accent-foreground first:rounded-l-lg last:rounded-r-lg data-highlighted:ring-2 data-highlighted:ring-primary data-highlighted:ring-offset-2 data-highlighted:rounded-lg data-highlighted:z-10"
				data-highlighted={filterHint && btn.type === Menu.FILTERS ? "" : undefined}
				onclick={() => onNavigate(btn.type)}
				disabled={!hasLoadedFeature(
					LoadedFeature.REMOTE_LOCALE,
					LoadedFeature.ICON_SETS,
					LoadedFeature.SUPPORTED_FEATURES
				)}
			>
				{#if btn.type === "profile"}
					<Avatar.Root>
						<Avatar.Image
							class="border-2 border-foreground rounded-full h-6 w-6 -mb-1"
							src={getUserDetails()?.details?.avatarUrl}
							alt={getUserDetails()?.details?.displayName}
						/>
						<Avatar.Fallback>
							{@render icon()}
						</Avatar.Fallback>
					</Avatar.Root>
				{:else}
					{@render icon()}
				{/if}

				<span class:font-bold={isSelected(btn.type)}>
					{btn.text}
				</span>
			</Button>
		{/each}
	</div>
</div>
