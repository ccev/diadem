import { getDisallowedPaths, getSitemapPages, sitemapPath } from "@/lib/server/seo";
import { getClientConfig } from "@/lib/services/config/config.server";
import { getSeoOrigin, resolveDefaultLocale } from "@/lib/utils/localePaths";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ url }) => {
	const { general } = getClientConfig();
	const lines = ["User-agent: *"];

	if (!general.allowCrawlers) {
		lines.push("Disallow: /");
	} else {
		const disallowedPaths = getDisallowedPaths(general.disallowedPaths);
		for (const path of disallowedPaths) {
			lines.push(`Disallow: ${path}`);
		}

		const defaultLocale = resolveDefaultLocale(general.defaultLocale);
		const pages = getSitemapPages(disallowedPaths, defaultLocale);
		if (pages.length > 0) {
			const origin = getSeoOrigin(general.url, url.origin);
			const sitemapUrl = new URL(sitemapPath, origin);
			lines.push("", `Sitemap: ${sitemapUrl.href}`);
		}
	}

	return new Response(lines.join("\n"), {
		headers: { "Content-Type": "text/plain; charset=utf-8" }
	});
};
