import type { AnyFilter, FilterCategory } from "@/lib/features/filters/filters";
import { deleteAllFeaturesOfType } from "@/lib/map/featuresGen.svelte";
import { MapObjectType } from "@/lib/mapObjects/mapObjectTypes";
import { updateAllMapObjects } from "@/lib/mapObjects/updateMapObject";
import { getUserSettings, updateUserSettings } from "@/lib/services/userSettings.svelte";

export function setFilterEnabled(
	type: MapObjectType,
	enabled: boolean,
	subCategory?: FilterCategory
) {
	const filter = getUserSettings().filters[type];
	const children = Object.values(filter).filter(
		(value): value is AnyFilter => value && typeof value === "object" && "category" in value
	);

	if (subCategory) {
		const child = children.find((item) => item.category === subCategory);
		if (!child) return;
		child.enabled = enabled;
		filter.enabled = children.some((item) => item.enabled);
		deleteAllFeaturesOfType(type);
	} else {
		filter.enabled = enabled;
		for (const child of children) child.enabled = enabled;
	}

	if (
		type === MapObjectType.POKESTOP ||
		type === MapObjectType.GYM ||
		type === MapObjectType.ROUTE
	) {
		deleteAllFeaturesOfType(MapObjectType.ROUTE);
	}
	updateUserSettings();
	void updateAllMapObjects();
}
