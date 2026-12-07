import { getRootOrigin } from "@/lib/native/runtime";
import { baseLocale, getLocale, isLocale, type Locale } from "@/lib/paraglide/runtime";
import { getConfig } from "@/lib/services/config/config";

export const localizedPagePaths = ["/", "/map", "/coverage", "/wayfarer"] as const;

export function resolveDefaultLocale(configuredLocale: unknown): Locale {
	return isLocale(configuredLocale) ? configuredLocale : baseLocale;
}

export function splitLocalePath(pathname: string): { path: string; locale?: Locale } {
	const encodedPrefix = /^\/([^/]+)/.exec(pathname)?.[1];
	if (!encodedPrefix) return { path: pathname };

	// SvelteKit matches decoded segments, while URL.pathname keeps their original encoding.
	try {
		const locale = decodeURIComponent(encodedPrefix);
		if (isLocale(locale)) {
			const path = pathname.slice(encodedPrefix.length + 1) || "/";
			return { path, locale };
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

export function getShareUrl(path: string): string {
	const url = new URL(path, getRootOrigin());
	const defaultLocale = resolveDefaultLocale(getConfig()?.general?.defaultLocale);
	url.pathname = localizePath(url.pathname, getLocale(), defaultLocale);
	url.searchParams.delete("lang");
	return url.href;
}

export function getLegacyShareRedirect(url: URL, defaultLocale: Locale): URL | undefined {
	const lang = url.searchParams.get("lang");
	if (lang === null) return;

	const { locale: urlLocale } = splitLocalePath(url.pathname);
	const legacyLocale = isLocale(lang) ? lang : defaultLocale;
	const locale = urlLocale ?? legacyLocale;

	const target = new URL(url);
	target.pathname = localizePath(url.pathname, locale, defaultLocale);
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
