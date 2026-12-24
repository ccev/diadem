import { expect, it, vi } from "vitest";
import { imageUrlToBase64 } from "./thumbnailUtils";

vi.mock("@/lib/services/config/config.server", () => ({}));
vi.mock("@/lib/services/themeMode", () => ({}));
vi.mock("@/lib/services/userSettings.svelte", () => ({}));

it.each(["", "  "])("skips the thumbnail fetch for an empty icon URL %j", async (url) => {
	const fetch = vi.fn<typeof globalThis.fetch>();
	await expect(imageUrlToBase64(fetch, url)).resolves.toBeNull();
	expect(fetch).not.toHaveBeenCalled();
});
