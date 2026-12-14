import type { Map } from "maplibre-gl";
import { afterEach, expect, it, vi } from "vitest";
import { getIsLocateFollowing, resetLocate, updateLocation } from "./geolocate.svelte";

vi.hoisted(() => vi.stubGlobal("$state", (value: unknown) => value));
vi.mock("@/lib/native/runtime", () => ({ isNative: () => false }));
vi.mock("@/lib/map/map.svelte", () => ({ getMap: () => undefined }));
vi.mock("@/lib/ui/toasts.svelte.js", () => ({ openToast: vi.fn() }));

afterEach(() => {
	resetLocate();
	vi.unstubAllGlobals();
});

it("jumps immediately in setup but keeps the locate button's normal animation and follow mode", () => {
	let onPosition!: PositionCallback;
	const clearWatch = vi.fn();
	vi.stubGlobal("navigator", {
		geolocation: {
			watchPosition: (callback: PositionCallback) => {
				onPosition = callback;
				return 42;
			},
			clearWatch
		}
	});
	const map = {
		getZoom: () => 10,
		once: vi.fn(),
		jumpTo: vi.fn(),
		flyTo: vi.fn()
	} as unknown as Map;
	const position = { coords: { latitude: 51, longitude: 6, heading: null } } as GeolocationPosition;

	updateLocation(map, true, false);
	onPosition(position);
	expect(map.jumpTo).toHaveBeenCalledWith({ center: [6, 51], zoom: 14.5 }, { data: "locate" });
	expect(map.flyTo).not.toHaveBeenCalled();
	expect(getIsLocateFollowing()).toBe(true);

	updateLocation(map, true);
	expect(clearWatch).toHaveBeenCalledWith(42);
	expect(getIsLocateFollowing()).toBe(false);

	updateLocation(map, true);
	onPosition(position);
	expect(map.flyTo).toHaveBeenCalledOnce();
	expect(map.jumpTo).toHaveBeenCalledOnce();
});
