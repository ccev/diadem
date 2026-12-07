import { baseLocale, isLocale, type Locale } from "@/lib/paraglide/runtime";

export const localizedPagePaths = ["/", "/map", "/coverage", "/wayfarer"] as const;

export function resolveDefaultLocale(configuredLocale: unknown): Locale {
	return isLocale(configuredLocale) ? configuredLocale : baseLocale;
}

export function splitLocalePath(pathname: string): { path: string; locale?: Locale } {
	const prefix = /^\/([^/]+)/.exec(pathname)?.[1];
	if (!prefix) return { path: pathname };
	// SvelteKit matches decoded segments, while URL.pathname keeps their original encoding.
	try {
		const locale = decodeURIComponent(prefix);
		if (isLocale(locale)) {
			return { path: pathname.slice(prefix.length + 1) || "/", locale };
		}
	} catch {
		// An invalid escape can't be a supported locale.
	}
	return { path: pathname };
}

export function stripSeoLocale(pathname: string): string {
	return splitLocalePath(pathname).path;
}

export function localizePath(pathname: string, locale: Locale, defaultLocale: Locale): string {
	const path = stripSeoLocale(pathname);
	if (locale === defaultLocale) return path;
	return `/${locale}${path === "/" ? "" : path}`;
}

export function getLegacyShareRedirect(url: URL, defaultLocale: Locale): URL | undefined {
	const lang = url.searchParams.get("lang");
	if (lang === null) return;
	const target = new URL(url);
	const { locale } = splitLocalePath(url.pathname);
	target.pathname = localizePath(
		url.pathname,
		locale ?? (isLocale(lang) ? lang : defaultLocale),
		defaultLocale
	);
	target.searchParams.delete("lang");
	return target;
}

export function getSeoOrigin(configuredUrl: string | undefined, requestOrigin: string): string {
	if (configuredUrl && URL.canParse(configuredUrl)) {
		const url = new URL(configuredUrl);
		if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
	}
	return requestOrigin;
}
