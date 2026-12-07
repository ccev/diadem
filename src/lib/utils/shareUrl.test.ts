import { afterEach, expect, it, vi } from "vitest";
import { localStorageKey } from "@/lib/paraglide/runtime";
import type { ClientConfig } from "@/lib/services/config/configTypes";

vi.mock("@/lib/native/runtime", () => ({ getRootOrigin: () => "https://map.example" }));

afterEach(() => vi.unstubAllGlobals());

it.each([
	["es", ["de-DE"], "en", "es", "/es/map"],
	[null, ["pl-PL"], "en", "pl", "/pl/map"],
	[null, ["ja-JP"], "en", "en", "/map"],
	[null, ["ja-JP"], "de", "en", "/en/map"],
	["de", ["en"], "de", "de", "/map"]
])(
	"keeps the UI preference independent of a German URL",
	async (saved, languages, defaultLocale, locale, path) => {
		vi.resetModules();
		vi.stubGlobal("window", { location: new URL("https://map.example/de/map") });
		vi.stubGlobal("navigator", { languages });
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => (key === localStorageKey ? saved : null),
			setItem: vi.fn()
		});
		const { getLocale } = await import("@/lib/paraglide/runtime");
		const { setConfig } = await import("@/lib/services/config/config");
		const { getShareUrl } = await import("./shareUrl");
		setConfig({ general: { defaultLocale } } as ClientConfig);

		expect(getLocale()).toBe(locale);
		expect(getShareUrl("/de/map?lat=50&lon=8#point")).toBe(
			`https://map.example${path}?lat=50&lon=8#point`
		);
	}
);
