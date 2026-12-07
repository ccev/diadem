import { getRootOrigin } from "@/lib/native/runtime";
import { getLocale } from "@/lib/paraglide/runtime";
import { getConfig } from "@/lib/services/config/config";
import { localizePath, resolveDefaultLocale } from "@/lib/utils/localePaths";

export function getShareUrl(path: string): string {
	const url = new URL(path, getRootOrigin());
	const defaultLocale = resolveDefaultLocale(getConfig()?.general?.defaultLocale);
	url.pathname = localizePath(url.pathname, getLocale(), defaultLocale);
	url.searchParams.delete("lang");
	return url.href;
}
