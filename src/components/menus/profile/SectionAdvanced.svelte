<script lang="ts">
	import { getUserSettings } from "@/lib/services/userSettings.svelte.js";
	import { RotateCcw, Wrench } from "@lucide/svelte";
	import Button from "@/components/ui/input/Button.svelte";
	import { getConfig } from "@/lib/services/config/config";
	import { closeMenu } from "@/lib/ui/menus.svelte";
	import MenuCard from "@/components/menus/MenuCard.svelte";
	import Toggle from "@/components/ui/input/Toggle.svelte";
	import NumberInput from "@/components/ui/input/NumberInput.svelte";
	import * as m from "@/lib/paraglide/messages";
	import { onSettingsChange } from "@/lib/services/settings";
	import { getMap, handleRotatePitchDisable, resetMap } from "@/lib/map/map.svelte";
</script>

<MenuCard title={m.settings_advanced()} Icon={Wrench}>
	<Toggle
		title={m.settings_show_debug_title()}
		description={m.settings_show_debug_description()}
		onclick={() => onSettingsChange("showDebugMenu", !getUserSettings().showDebugMenu)}
		value={getUserSettings().showDebugMenu}
	/>

	<Toggle
		title={m.settings_rotate_pitch_title()}
		description={m.settings_rotate_pitch_description()}
		onclick={() => {
			const newValue = !getUserSettings().enableRotatePitch;

			if (!newValue) {
				resetMap();
			}

			onSettingsChange("enableRotatePitch", newValue);
			const map = getMap();
			if (map) handleRotatePitchDisable(map);
		}}
		value={!getUserSettings().enableRotatePitch}
	/>

	<Toggle
		title={m.settings_load_map_objects_while_moving_title()}
		description={m.settings_load_map_objects_while_moving_description()}
		onclick={() =>
			onSettingsChange("loadMapObjectsWhileMoving", !getUserSettings().loadMapObjectsWhileMoving)}
		value={getUserSettings().loadMapObjectsWhileMoving}
	/>

	<NumberInput
		title={m.settings_load_map_objects_padding_title()}
		description={m.settings_load_map_objects_padding_description()}
		value={getUserSettings().loadMapObjectsPadding}
		onchange={(e) =>
			onSettingsChange(
				"loadMapObjectsPadding",
				parseFloat((e.target as HTMLInputElement)?.value) || 0
			)}
		min="0"
		step="10"
	/>
	{#if getConfig().general.onboarding !== false}
		<Button
			variant="outline"
			class="my-2 w-full"
			onclick={() => {
				closeMenu();
				onSettingsChange("onboardingCompleted", false);
			}}
		>
			<RotateCcw class="size-4" />
			{m.onboarding_restart()}
		</Button>
	{/if}
</MenuCard>
