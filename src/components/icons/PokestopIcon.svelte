<script lang="ts">
	import { Icon, type LucideIconNode, type LucideProps } from "@lucide/svelte";

	const iconNode: LucideIconNode[] = [
		["circle", { r: 9.75 }],
		[
			"path",
			{
				d: "M-6.28 -.57a6.3 6.3 0 0 1 12.56 0H3.29a3.34 3.34 0 0 0-6.58 0ZM-6.28 .57a6.3 6.3 0 0 0 12.56 0H3.29a3.34 3.34 0 0 1-6.58 0Z",
				fill: "currentColor",
				stroke: "none"
			}
		],
		["circle", { r: 2.32, fill: "currentColor", stroke: "none" }],
		["path", { d: "M-3.35 14.33h6.7" }]
	];

	const props: LucideProps = $props();
</script>

<Icon {...props} {iconNode} viewBox="-12 -11.07 24 28" />
