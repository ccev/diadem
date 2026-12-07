import type { Reroute } from "@sveltejs/kit";
import { allMapObjectTypes } from "@/lib/mapObjects/mapObjectTypes";
import { localizedPagePaths, splitLocalePath } from "@/lib/utils/localePaths";

const publicPages = new Set<string>(localizedPagePaths);
const shareSections = new Set<string>(["a", "filter", ...allMapObjectTypes]);

export const reroute: Reroute = ({ url }) => {
	const { locale, path } = splitLocalePath(url.pathname);
	if (!locale) return;

	let decodedPath: string;
	try {
		decodedPath = decodeURI(path);
	} catch {
		// Leave malformed paths for SvelteKit to handle.
		return;
	}

	// Match public pages and share routes. Ignore a single trailing slash, like SvelteKit.
	const pagePath = decodedPath.replace(/([^/])\/$/, "$1");
	const [, section] = decodedPath.split("/", 2);
	if (publicPages.has(pagePath) || shareSections.has(section)) {
		return path;
	}
};
