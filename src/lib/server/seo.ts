import { locales, type Locale } from "@/lib/paraglide/runtime";
import type { ClientConfig } from "@/lib/services/config/configTypes";
import {
	getSeoOrigin,
	localizedPagePaths,
	localizePath,
	resolveDefaultLocale,
	splitLocalePath
} from "@/lib/utils/localePaths";

export const sitemapPath = "/sitemap.xml";

export function getDisallowedPaths(configuredPaths: readonly string[] = []): string[] {
	const rules = [...configuredPaths, "/map", "/login", "/logout", "/coverage", "/filter"];
	const disallowedPaths = new Set<string>();

	for (const rule of rules) {
		if (!rule.startsWith("/")) continue;
		disallowedPaths.add(rule);

		const path = rule.endsWith("$") ? rule.slice(0, -1) : rule;
		const { locale: ruleLocale } = splitLocalePath(path);
		if (rule === "/" || ruleLocale) continue;

		// The exact root rule (/$) becomes /de$, /en$, and so on.
		const suffix = rule === "/$" ? "$" : rule;
		for (const locale of locales) {
			disallowedPaths.add(`/${locale}${suffix}`);
		}
	}

	return [...disallowedPaths];
}

export function isDisallowedPath(path: string, rules: readonly string[]): boolean {
	// Match the same path prefixes, wildcards, and end anchors that robots.txt advertises.
	return rules.some((rule) => {
		const anchored = rule.endsWith("$");
		const pattern = anchored ? rule.slice(0, -1) : rule;
		const [prefix, ...parts] = pattern.split("*");
		if (!path.startsWith(prefix)) return false;
		if (parts.length === 0) return !anchored || path === prefix;

		let end = path.length;
		if (anchored) {
			const suffix = parts.pop() ?? "";
			if (!path.endsWith(suffix)) return false;
			end -= suffix.length;
		}

		let offset = prefix.length;
		for (const part of parts) {
			const start = path.indexOf(part, offset);
			if (start === -1) return false;
			offset = start + part.length;
		}
		return offset <= end;
	});
}

function getCrawlableVariants(pagePath: string, defaultLocale: Locale, rules: readonly string[]) {
	const variants = locales.map((locale) => ({
		locale,
		path: localizePath(pagePath, locale, defaultLocale)
	}));
	return variants.filter(({ path }) => !isDisallowedPath(path, rules));
}

export function getSitemapPages(rules: readonly string[], defaultLocale: Locale) {
	if (isDisallowedPath(sitemapPath, rules)) return [];

	// Only stable pages belong in the sitemap.
	const pages = localizedPagePaths.map((path) => getCrawlableVariants(path, defaultLocale, rules));
	return pages.filter((variants) => variants.length > 0);
}

export function escapeHtml(value: string): string {
	return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

export function addSeoMetadata(
	html: string,
	url: URL,
	seoLocale: Locale | undefined,
	general: ClientConfig["general"]
): string {
	const defaultLocale = resolveDefaultLocale(general.defaultLocale);
	const { pathname } = url;
	const { path } = splitLocalePath(pathname);
	const canonicalPath = seoLocale ? localizePath(path, seoLocale, defaultLocale) : pathname;

	const disallowedPaths = getDisallowedPaths(general.disallowedPaths);
	const isBlocked =
		isDisallowedPath(pathname, disallowedPaths) ||
		(canonicalPath !== pathname && isDisallowedPath(canonicalPath, disallowedPaths));
	const origin = getSeoOrigin(general.url, url.origin);

	const headTags: string[] = [];
	const addMeta = (attribute: "name" | "property", key: string, value: string) => {
		const identifier = `${attribute}="${key}"`;
		if (!html.includes(identifier)) {
			headTags.push(`<meta ${identifier} content="${escapeHtml(value)}">`);
		}
	};

	let robots = "index, follow";
	if (!general.allowCrawlers) {
		robots = "noindex, nofollow";
	} else if (isBlocked) {
		robots = "noindex, follow";
	}
	addMeta("name", "robots", robots);

	if (general.description) {
		addMeta("name", "description", general.description);
		addMeta("property", "og:description", general.description);
		addMeta("name", "twitter:description", general.description);
	}

	if (seoLocale) {
		const canonical = new URL(canonicalPath, origin).href;
		if (!html.includes('rel="canonical"')) {
			headTags.push(`<link rel="canonical" href="${escapeHtml(canonical)}">`);
		}
		addMeta("property", "og:url", canonical);

		if (general.allowCrawlers && !isBlocked) {
			const alternates = getCrawlableVariants(path, defaultLocale, disallowedPaths);
			for (const { locale, path } of alternates) {
				const href = escapeHtml(new URL(path, origin).href);
				headTags.push(`<link rel="alternate" hreflang="${locale}" href="${href}">`);
				if (locale === defaultLocale) {
					headTags.push(`<link rel="alternate" hreflang="x-default" href="${href}">`);
				}
			}
		}
	}

	if (general.image || seoLocale) {
		const image = general.image || new URL("/thumbnail.png", origin).href;
		addMeta("property", "og:image", image);
		addMeta("name", "twitter:image:src", image);
		addMeta("name", "twitter:card", "summary_large_image");
	}

	const { mapName } = general;
	if (!/<title(?:\s|>)/.test(html)) {
		headTags.push(`<title>${escapeHtml(mapName)}</title>`);
	}
	addMeta("property", "og:title", mapName);
	addMeta("name", "twitter:title", mapName);
	addMeta("property", "og:site_name", mapName);
	addMeta("name", "twitter:site", mapName);
	addMeta("property", "og:type", "website");

	if (headTags.length === 0) return html;
	return html.replace("</head>", headTags.join("\n") + "\n</head>");
}
