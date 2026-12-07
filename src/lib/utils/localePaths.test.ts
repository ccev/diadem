import { afterEach, describe, expect, it, vi } from "vitest";
import { localStorageKey } from "@/lib/paraglide/runtime";
import type { ClientConfig } from "@/lib/services/config/configTypes";
import { getSeoOrigin, localizePath, resolveDefaultLocale, splitLocalePath } from "./localePaths";

vi.mock("@/lib/native/runtime", () => ({ getRootOrigin: () => "https://map.example" }));

describe("localized share paths", () => {
	it.each([
		["/", "/de"],
		["/map", "/de/map"],
		["/es/pokemon/123", "/de/pokemon/123"],
		["/d%65/pokemon/123", "/de/pokemon/123"],
		["/a/new%20town", "/de/a/new%20town"]
	])("localizes %s to %s", (path, expected) => {
		expect(localizePath(path, "de", "en")).toBe(expected);
	});

	it("only matches supported locales as full segments", () => {
		expect(splitLocalePath("/de")).toEqual({ path: "/", locale: "de" });
		expect(splitLocalePath("/en/map")).toEqual({ path: "/map", locale: "en" });
		expect(splitLocalePath("/xx/map")).toEqual({ path: "/xx/map" });
		expect(splitLocalePath("/details/123")).toEqual({ path: "/details/123" });
		expect(localizePath("/de/gym/123", "en", "en")).toBe("/gym/123");
	});
});

describe("localized share URLs", () => {
	afterEach(() => vi.unstubAllGlobals());

	it.each([
		["es", ["de-DE"], "en", "es", "/es/map"],
		[null, ["pl-PL"], "en", "pl", "/pl/map"],
		[null, ["ja-JP"], "en", "en", "/map"],
		[null, ["ja-JP"], "de", "en", "/en/map"],
		["de", ["en"], "de", "de", "/map"]
	])(
		"uses the UI locale for a German URL (saved: %s, browser: %j, default: %s)",
		async (savedLocale, languages, defaultLocale, expectedLocale, expectedPath) => {
			vi.resetModules();
			vi.stubGlobal("window", { location: new URL("https://map.example/de/map") });
			vi.stubGlobal("navigator", { languages });
			vi.stubGlobal("localStorage", {
				getItem: (key: string) => (key === localStorageKey ? savedLocale : null),
				setItem: vi.fn()
			});
			const { getLocale } = await import("@/lib/paraglide/runtime");
			const { setConfig } = await import("@/lib/services/config/config");
			const { getShareUrl } = await import("./localePaths");
			setConfig({ general: { defaultLocale } } as ClientConfig);

			expect(getLocale()).toBe(expectedLocale);
			expect(getShareUrl("/de/map?lat=50&lon=8&lang=pt#point")).toBe(
				`https://map.example${expectedPath}?lat=50&lon=8&lang=pt#point`
			);
		}
	);
});

it("falls back to the base locale if the configured locale is missing or unsupported", () => {
	expect(resolveDefaultLocale(undefined)).toBe("en");
	expect(resolveDefaultLocale("xx")).toBe("en");
});

it("uses the instance URL for SEO when configured, otherwise the request origin", () => {
	expect(getSeoOrigin("https://map.example/", "http://localhost:5173")).toBe("https://map.example");
	expect(getSeoOrigin("map.example", "http://localhost:5173")).toBe("http://localhost:5173");
});
