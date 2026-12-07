import { getCurrentPath, openLocationPopup } from "@/lib/mapObjects/interact";
import { getMapObjectAtPoint } from "@/lib/map/mapObjectsAtPoint";
import { setCurrentScoutCenter } from "@/lib/features/scout.svelte";
import { formattedCoordinates } from "@/lib/features/location.svelte";
import { getOpenedMenu, Menu } from "@/lib/ui/menus.svelte";
import { Coords } from "@/lib/utils/coordinates";
import {
	backupShareUrl,
	canNativeShare,
	copyToClipboard,
	hasClipboardWrite
} from "@/lib/utils/device";
import { getRootOrigin } from "@/lib/native/runtime";
import { m } from "@/lib/paraglide/messages";
import { getLocale } from "@/lib/paraglide/runtime";
import { Copy, Link, Share2 } from "@lucide/svelte";
import { openQuickActions } from "@/lib/ui/quickActions.svelte";
import { getPrimaryPopupActions } from "@/lib/ui/primaryPopupActions";
import { getPopupProps } from "@/lib/ui/popupProps";
import { longPressDuration } from "@/lib/ui/actions/quickPress";
import type { Map, MapMouseEvent, MapTouchEvent } from "maplibre-gl";

let pressTimer: ReturnType<typeof setTimeout> | undefined;
let suppressClickUntil = 0;

export function registerMapLocationEvents(map: Map) {
	map.on("contextmenu", onLocationContext);
	map.on("touchstart", (event) => {
		resetMapPress();
		if (event.originalEvent.touches.length !== 1) return;

		pressTimer = setTimeout(() => onLocationContext(event), longPressDuration);
	});
	map.on("touchend", onMapTouchEnd);
	map.on("touchmove", clearPressTimer);
	map.on("touchcancel", onMapTouchEnd);
}

export function onMapTouchEnd() {
	clearPressTimer();
	if (suppressClickUntil) suppressClickUntil = Date.now() + 800;
}

export function resetMapPress() {
	clearPressTimer();
	suppressClickUntil = 0;
}

export function shouldSuppressMapClick() {
	return Date.now() < suppressClickUntil;
}

export function onLocationContext(event: MapMouseEvent | MapTouchEvent) {
	const { originalEvent, point } = event;
	clearPressTimer();
	event.preventDefault();
	originalEvent.preventDefault();

	if (event.type === "contextmenu" && shouldSuppressMapClick()) return;

	const isTouch = "pointerType" in originalEvent && originalEvent.pointerType === "touch";
	if (event.type === "touchstart" || isTouch) suppressClickUntil = Infinity;

	if (getOpenedMenu() === Menu.SCOUT) {
		setCurrentScoutCenter(Coords.infer(event.lngLat));
		return;
	}

	const data = getMapObjectAtPoint(point, { quickActions: true });
	if (!data) {
		openLocationPopup(Coords.infer(event.lngLat));
		return;
	}

	const actionCoords = new Coords(data.lat, data.lon);
	const canvas = event.target.getCanvas();
	const bounds = canvas.getBoundingClientRect();
	openQuickActions({
		x: bounds.left + point.x,
		y: bounds.top + point.y,
		title: getPopupProps(data)?.title ?? "",
		getActions: () => {
			const actions = getPrimaryPopupActions(data, actionCoords.lat, actionCoords.lon);
			const path = getCurrentPath({ data });
			const url = new URL(getRootOrigin() + path);
			url.searchParams.set("lang", getLocale());

			const shareUrl = url.toString();
			const canCopy = hasClipboardWrite();
			if (canNativeShare({ url: shareUrl })) {
				actions.push({
					label: m.popup_share(),
					Icon: Share2,
					onclick: () => backupShareUrl(shareUrl)
				});
			} else if (canCopy) {
				actions.push({
					label: m.copy_link(),
					Icon: Link,
					onclick: () => copyToClipboard(shareUrl)
				});
			}

			if (canCopy) {
				actions.push({
					label: m.context_menu_copy_coordinates(),
					Icon: Copy,
					onclick: () => copyToClipboard(formattedCoordinates(actionCoords))
				});
			}
			return actions;
		},
		trigger: canvas
	});
}

export function clearPressTimer() {
	clearTimeout(pressTimer);
	pressTimer = undefined;
}
