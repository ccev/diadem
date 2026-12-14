import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { MapObjectType } from "@/lib/mapObjects/mapObjectTypes";
import { setFilterEnabled } from "@/lib/features/filters/filterControls";
import {
	getDefaultUserSettings,
	getUserSettings,
	getUserSettingsFromServer,
	isInitialCenterPending,
	setUserSettings
} from "./userSettings.svelte";
import { getInitialMapPositionMain } from "@/lib/map/mapPositionParams.svelte";

const scene = vi.hoisted(() => {
	vi.stubGlobal(
		"$state",
		Object.assign((value: unknown) => value, { snapshot: structuredClone })
	);
	return {
		general: {
			onboarding: undefined as boolean | undefined,
			centerOnIp: undefined as boolean | undefined,
			defaultLat: 52,
			defaultLon: 6
		},
		user: { details: undefined as { id: string } | undefined },
		fetch: vi.fn(),
		refresh: vi.fn(),
		persist: vi.fn()
	};
});
vi.mock("$app/environment", () => ({ browser: true }));
vi.mock("@/lib/services/config/config", () => ({
	getConfig: () => ({
		general: scene.general,
		uiconSets: [{ id: "test", url: "/icons" }]
	})
}));
vi.mock("@/lib/services/themeMode", () => ({
	getDefaultMapStyle: () => ({ id: "test", url: "/style" })
}));
vi.mock("@/lib/services/user/userDetails.svelte.js", () => ({ getUserDetails: () => scene.user }));
vi.mock("@/lib/features/activeSearch.svelte", () => ({}));
vi.mock("@/lib/services/ingameLocale", () => ({}));
vi.mock("@/lib/services/uicons.svelte", () => ({}));
vi.mock("@/lib/services/masterfile", () => ({}));
vi.mock("@/lib/ui/overlays.svelte", () => ({}));
vi.mock("@/lib/native/runtime", () => ({ isNative: () => false }));
vi.mock("@/lib/map/featuresGen.svelte", () => ({ deleteAllFeaturesOfType: vi.fn() }));
vi.mock("@/lib/mapObjects/updateMapObject", () => ({ updateAllMapObjects: scene.refresh }));

beforeEach(() => {
	vi.clearAllMocks();
	const localStorage = { setItem: scene.persist };
	vi.stubGlobal("window", { localStorage, location: { search: "" } });
	vi.stubGlobal("localStorage", localStorage);
	vi.stubGlobal("fetch", scene.fetch.mockReset());
	scene.user.details = undefined;
	scene.general.onboarding = undefined;
	scene.general.centerOnIp = undefined;
	setUserSettings();
});
afterAll(() => vi.unstubAllGlobals());

it("starts new users with all four categories off and keeps the previous defaults when disabled", () => {
	const { filters, onboardingCompleted } = getUserSettings();
	expect(onboardingCompleted).toBe(false);
	expect([
		filters.pokemon.enabled,
		filters.pokestop.enabled,
		filters.gym.enabled,
		filters.station.enabled
	]).toEqual([false, false, false, false]);
	expect(filters.gym.raid.enabled).toBe(false);
	scene.general.onboarding = false;
	expect(getDefaultUserSettings()).toMatchObject({
		onboardingCompleted: true,
		filters: { gym: { enabled: true, raid: { enabled: true } } }
	});
});

it("loads and saves a guest's initial center once without changing their onboarding state", async () => {
	scene.fetch.mockResolvedValueOnce(
		Response.json({ result: {}, initialCenter: { lat: 0, lng: 1 } })
	);
	expect(isInitialCenterPending()).toBe(true);
	await getUserSettingsFromServer();
	expect(scene.fetch).toHaveBeenCalledWith("/api/user/settings?initial", expect.anything());
	expect(isInitialCenterPending()).toBe(false);
	expect(getInitialMapPositionMain().center).toEqual({ lat: 0, lng: 1 });
	expect(getUserSettings().onboardingCompleted).toBe(false);
	expect(JSON.parse(scene.persist.mock.calls[0][1]).mapPosition.center).toEqual({ lat: 0, lng: 1 });
	await getUserSettingsFromServer();
	expect(scene.fetch).toHaveBeenCalledOnce();
});

it("uses the configured center when the private lookup fails or is disabled", async () => {
	scene.fetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
	await getUserSettingsFromServer();
	expect(isInitialCenterPending()).toBe(false);
	expect(getInitialMapPositionMain().center).toEqual({ lat: 52, lng: 6 });
	scene.general.centerOnIp = false;
	setUserSettings();
	expect(isInitialCenterPending()).toBe(false);
	await getUserSettingsFromServer();
	expect(scene.fetch).toHaveBeenCalledOnce();
});

it("uses account settings on a fresh device and the normal endpoint on subsequent loads", async () => {
	scene.user.details = { id: "visitor" };
	const mapPosition = { center: { lat: 40, lng: 10 }, zoom: 12 };
	scene.fetch.mockResolvedValueOnce(
		Response.json({ result: { mapPosition }, initialCenter: { lat: 0, lng: 1 } })
	);
	await getUserSettingsFromServer();
	expect(getInitialMapPositionMain()).toEqual(mapPosition);
	expect(getUserSettings().onboardingCompleted).toBe(true);
	scene.fetch.mockResolvedValueOnce(Response.json({ result: { mapPosition } }));
	await getUserSettingsFromServer();
	expect(scene.fetch).toHaveBeenLastCalledWith("/api/user/settings", expect.anything());
});

it("preserves legacy users' positions and gives explicit map links precedence", async () => {
	setUserSettings({ mapPosition: { center: { lat: 10, lng: 11 }, zoom: 12 } });
	await getUserSettingsFromServer();
	expect(scene.fetch).not.toHaveBeenCalled();
	expect(getUserSettings().onboardingCompleted).toBe(true);
	expect(getInitialMapPositionMain().center).toEqual({ lat: 10, lng: 11 });
	window.location.search = "?lat=5&lon=42&zoom=13";
	expect(getInitialMapPositionMain()).toEqual({ center: { lat: 5, lng: 42 }, zoom: 13 });
});

it("toggles plain Power Spots and Max Battles together", () => {
	const { station } = getUserSettings().filters;
	for (const enabled of [true, false]) {
		setFilterEnabled(MapObjectType.STATION, enabled);
		expect(station.enabled).toBe(enabled);
		expect(station.stationPlain.enabled).toBe(enabled);
		expect(station.maxBattle.enabled).toBe(enabled);
	}
});

it("enables every child and saves and refreshes on each change", () => {
	const { pokestop, gym } = getUserSettings().filters;
	setFilterEnabled(MapObjectType.POKESTOP, true);
	expect(
		[
			pokestop.pokestopPlain,
			pokestop.quest,
			pokestop.invasion,
			pokestop.lure,
			pokestop.contest,
			pokestop.kecleon,
			pokestop.goldPokestop
		].every((child) => child.enabled)
	).toBe(true);
	setFilterEnabled(MapObjectType.POKESTOP, false, "quest");
	expect(pokestop.quest.enabled).toBe(false);
	expect(pokestop.enabled).toBe(true);

	setFilterEnabled(MapObjectType.GYM, true);
	expect(gym.gymPlain.enabled && gym.raid.enabled).toBe(true);
	setFilterEnabled(MapObjectType.GYM, false, "gymPlain");
	setFilterEnabled(MapObjectType.GYM, false, "raid");
	expect(gym.enabled).toBe(false);
	setFilterEnabled(MapObjectType.GYM, true, "raid");
	expect(gym.enabled).toBe(true);
	expect(gym.gymPlain.enabled).toBe(false);
	expect(scene.persist).toHaveBeenCalledTimes(6);
	expect(scene.refresh).toHaveBeenCalledTimes(6);
});
