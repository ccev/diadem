<script lang="ts">
	import { Icon, type LucideIconNode, type LucideProps } from "@lucide/svelte";

	const iconNode: LucideIconNode[] = [
		["circle", { r: 6.875 }],
		[
			"path",
			{
				transform: "rotate(-31)",
				d: "M-29.332 -3.975A29.6 29.6 0 0 1 29.332 -3.975H13.6323A14.2 14.2 0 0 0-13.6323 -3.975ZM-29.332 3.975H-13.6323A14.2 14.2 0 0 0 13.6323 3.975H44.25L1 49V29.58A29.6 29.6 0 0 1-29.332 3.975Z"
			}
		]
	];

	const props: LucideProps = $props();
</script>

<Icon {...props} {iconNode} viewBox="-32.5 -32 77 76" fill="currentColor" stroke="none" />
