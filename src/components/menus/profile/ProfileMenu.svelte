<script lang="ts">
	import ProfileCard from "@/components/ui/user/ProfileCard.svelte";
	import { isSupportedFeature } from "@/lib/services/supportedFeatures";
	import SectionAppearance from "@/components/menus/profile/SectionAppearance.svelte";
	import SectionIcons from "@/components/menus/profile/SectionIcons.svelte";
	import SectionAdvanced from "@/components/menus/profile/SectionAdvanced.svelte";
	import SectionInstance from "@/components/menus/profile/SectionInstance.svelte";
	import SignInButton from "@/components/ui/user/SignInButton.svelte";
	import { isInstanceUrlBaked, isNative } from "@/lib/native/runtime";
	import { RotateCcw } from "@lucide/svelte";
	import Button from "@/components/ui/input/Button.svelte";
	import { getConfig } from "@/lib/services/config/config";
	import { closeMenu } from "@/lib/ui/menus.svelte";
	import * as m from "@/lib/paraglide/messages";
	import { onSettingsChange } from "@/lib/services/settings";
</script>

<div class="space-y-2">
	<SignInButton />

	{#if isSupportedFeature("auth")}
		<ProfileCard />
	{/if}

	<SectionAppearance />
	<SectionIcons />
	<SectionAdvanced />
	{#if isNative() && !isInstanceUrlBaked()}
		<SectionInstance />
	{/if}
	{#if getConfig().general.onboarding !== false}
		<Button
			variant="outline"
			class="w-full"
			onclick={() => {
				closeMenu();
				onSettingsChange("onboardingCompleted", false);
			}}
		>
			<RotateCcw class="size-4" />
			{m.onboarding_restart()}
		</Button>
	{/if}
</div>
