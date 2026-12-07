import { redirect, type Handle, type ServerInit } from "@sveltejs/kit";

import { getUserByDiscordId } from "@/lib/server/auth/auth";
import {
	AUTH_BASE_PATH,
	auth,
	getAuthSession,
	getDiscordAccessToken,
	isAuthEnabled
} from "@/lib/server/auth/betterAuth";
import { TTLCache } from "@isaacs/ttlcache";
import { getEveryonePerms, updatePermissions } from "@/lib/server/auth/permissions";
import type { User } from "@/lib/server/db/internal/schema";
import { PERMISSION_UPDATE_INTERVAL } from "@/lib/constants";
import type { Perms } from "@/lib/utils/features";
import { getServerAsyncLocalStorage, type Locale } from "@/lib/paraglide/runtime";
import { paraglideMiddleware } from "@/lib/paraglide/server";
import { sequence } from "@sveltejs/kit/hooks";
import { setServerLoggerFactory } from "@/lib/utils/logger";
import { getServerLogger } from "@/lib/server/logging";
import { getClientConfig } from "@/lib/services/config/config.server";
import { setConfig } from "@/lib/services/config/config";
import { addSeoMetadata, sitemapPath } from "@/lib/server/seo";
import {
	getLegacyShareRedirect,
	resolveDefaultLocale,
	splitLocalePath
} from "@/lib/utils/localePaths";

process.title = "Diadem";

function isSeoRoute(routeId: string | null) {
	return routeId?.startsWith("/(main)/") || routeId?.startsWith("/(share)/");
}

const handleLegacyShareLinks: Handle = ({ event, resolve }) => {
	if (isSeoRoute(event.route.id) && !event.isRemoteRequest) {
		const defaultLocale = resolveDefaultLocale(getClientConfig().general.defaultLocale);
		const target = getLegacyShareRedirect(event.url, defaultLocale);
		if (target) redirect(308, target.href);
	}
	return resolve(event);
};

const handleLocale: Handle = ({ event, resolve }) =>
	paraglideMiddleware(event.request, ({ locale }) => {
		// Public pages and thumbnails use the locale in the URL or the instance default.
		let seoLocale: Locale | undefined;
		if (isSeoRoute(event.route.id)) {
			const { locale: urlLocale } = splitLocalePath(event.url.pathname);
			seoLocale = urlLocale ?? resolveDefaultLocale(getClientConfig().general.defaultLocale);
		}

		const pageLocale = seoLocale ?? locale;
		const render = () =>
			resolve(event, {
				transformPageChunk: ({ html }) => {
					if (html.includes("</head>")) {
						const { general } = getClientConfig();
						html = addSeoMetadata(html, event.url, seoLocale, general);
					}
					return html.replace("%lang%", pageLocale);
				}
			});
		if (!seoLocale) return render();

		const storage = getServerAsyncLocalStorage();
		const context = storage?.getStore();
		if (!storage || !context) return render();

		return storage.run({ ...context, locale: seoLocale }, render);
	});

const permissionCache: TTLCache<string, Perms> = new TTLCache({
	ttl: PERMISSION_UPDATE_INTERVAL * 1000
});
const authLog = getServerLogger("auth");
const permissionUpdateInFlight = new Map<string, Promise<Perms>>();

const publicRoutePrefixes = ["/api/locale/", "/assets/"];
const publicRoutes = new Set([
	"/api/config",
	"/api/pogodata",
	"/api/koji",
	"/api/stats",
	"/robots.txt",
	sitemapPath
]);

function isPublicRoute(pathname: string) {
	return (
		publicRoutes.has(pathname) || publicRoutePrefixes.some((prefix) => pathname.startsWith(prefix))
	);
}

function updatePermissionsLocked(user: User, accessToken: string, thisFetch: typeof fetch) {
	let updatePromise = permissionUpdateInFlight.get(user.id);
	if (!updatePromise) {
		updatePromise = updatePermissions(user, accessToken, thisFetch).finally(() => {
			permissionUpdateInFlight.delete(user.id);
		});
		permissionUpdateInFlight.set(user.id, updatePromise);
	}
	return updatePromise;
}

const handleAuth: Handle = async ({ event, resolve }) => {
	if (process.env.BUILD_TARGET === "native") {
		event.locals.perms = { everywhere: [], areas: [] };
		event.locals.user = null;
		event.locals.session = null;
		return resolve(event);
	}

	if (auth && event.url.pathname.startsWith(`${AUTH_BASE_PATH}/`)) {
		return auth.handler(event.request);
	}

	// These endpoints never use request-specific permissions. Avoid a session, database,
	// and Koji lookup so they remain safe and useful CDN cache candidates.
	if (isPublicRoute(event.url.pathname)) {
		event.locals.perms = { everywhere: [], areas: [] };
		event.locals.user = null;
		event.locals.session = null;
		return resolve(event);
	}

	event.locals.perms = await getEveryonePerms(event.fetch);
	event.locals.user = null;
	event.locals.session = null;

	if (!isAuthEnabled()) {
		return resolve(event);
	}

	const authSession = await getAuthSession(event);
	if (!authSession?.session || !authSession.user) {
		return resolve(event);
	}

	const discordId = authSession.user.discordId;
	if (!discordId) {
		authLog.warning("Authenticated user has no discordId in Better Auth session");
		return resolve(event);
	}

	const user = await getUserByDiscordId(discordId);
	if (!user) {
		authLog.warning(`No user row found for Discord id ${discordId}`);
		return resolve(event);
	}

	let perms = permissionCache.get(user.id);
	if (!perms) {
		const accessToken = await getDiscordAccessToken(event);
		try {
			perms = await updatePermissionsLocked(user, accessToken ?? "", event.fetch);
			permissionCache.set(user.id, perms);
		} catch (error) {
			authLog.warning(`Failed to update permissions for user ${user.id}: ${error}`);
			perms = event.locals.perms;
		}
	}

	event.locals.user = user;
	event.locals.session = authSession.session;
	event.locals.perms = perms;
	return resolve(event);
};

export const init: ServerInit = async () => {
	// set config for ssr
	const config = getClientConfig();
	setConfig(config);

	setServerLoggerFactory((name) => {
		const winstonLogger = getServerLogger(name);
		return {
			debug: (message, ...args) => winstonLogger.debug(message, ...args),
			info: (message, ...args) => winstonLogger.info(message, ...args),
			warning: (message, ...args) => winstonLogger.warning(message, ...args),
			error: (message, ...args) => winstonLogger.error(message, ...args),
			crit: (message, ...args) => winstonLogger.crit(message, ...args)
		};
	});

	if (process.env.BUILD_TARGET === "native") return;

	const { initDiadem } = await import("@/lib/server/init");
	await initDiadem();
};

export const handle: Handle = sequence(handleLegacyShareLinks, handleAuth, handleLocale);
