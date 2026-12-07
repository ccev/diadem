import { escapeHtml, getDisallowedPaths, getSitemapPages } from "@/lib/server/seo";
import { getClientConfig } from "@/lib/services/config/config.server";
import { getSeoOrigin, resolveDefaultLocale } from "@/lib/utils/localePaths";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ url }) => {
	const { general } = getClientConfig();
	if (!general.allowCrawlers) return new Response(null, { status: 404 });

	const defaultLocale = resolveDefaultLocale(general.defaultLocale);
	const disallowedPaths = getDisallowedPaths(general.disallowedPaths);
	const pages = getSitemapPages(disallowedPaths, defaultLocale);
	if (pages.length === 0) return new Response(null, { status: 404 });

	const origin = getSeoOrigin(general.url, url.origin);
	const lines = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'
	];

	for (const variants of pages) {
		const urls = variants.map(({ path, locale }) => ({
			locale,
			href: escapeHtml(new URL(path, origin).href)
		}));
		const alternates = urls.map(
			({ locale, href }) => `    <xhtml:link rel="alternate" hreflang="${locale}" href="${href}" />`
		);
		const defaultHref = urls.find(({ locale }) => locale === defaultLocale)?.href;
		if (defaultHref) {
			alternates.push(
				`    <xhtml:link rel="alternate" hreflang="x-default" href="${defaultHref}" />`
			);
		}

		for (const { href } of urls) {
			lines.push("  <url>", `    <loc>${href}</loc>`, ...alternates, "  </url>");
		}
	}

	lines.push("</urlset>");
	return new Response(lines.join("\n"), {
		headers: { "Content-Type": "application/xml; charset=utf-8" }
	});
};
