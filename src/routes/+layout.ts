import { browser } from "$app/environment";
import { redirect } from "@sveltejs/kit";
import { setConfig } from "@/lib/services/config/config";
import { getMapPath } from "@/lib/utils/getMapPath";
import { getInstanceUrl, isNative } from "@/lib/native/runtime";
import { setUserSettings, updateUserSettings } from "@/lib/services/userSettings.svelte";
import type { LayoutLoad } from "./$types";
import type { ClientConfig } from "@/lib/services/config/configTypes";
import { getHeaders, parseResponse } from "@/lib/utils/requests";

export const ssr = false;

export const load: LayoutLoad = async ({ fetch, url, route, untrack }) => {
	// OAuth reaches this page by a full browser navigation. Don't make ordinary
	// client-side route changes rerun the application bootstrap.
	if (untrack(() => route.id === "/(auth)/login/discord/native")) {
		return { nativeAuthHandoff: true };
	}
	if (!browser) return;

	// First run on native (no instance chosen yet): show the instance-gate screen.
	if (isNative() && !getInstanceUrl()) {
		return { needsInstanceGate: true };
	}

	// show an error if instance isn't reachable
	let config: ClientConfig;
	try {
		const configResponse = await fetch("/api/config", { headers: getHeaders() });
		if (!configResponse.ok) throw new Error(`config ${configResponse.status}`);
		config = await parseResponse<ClientConfig>(configResponse);
	} catch {
		return { configError: true, offline: browser && !navigator.onLine };
	}
	setConfig(config);

	try {
		const raw = window.localStorage?.getItem("userSettings");
		const saved: unknown = raw ? JSON.parse(raw) : null;
		if (saved && typeof saved === "object" && !Array.isArray(saved)) setUserSettings(saved);
		else setUserSettings();
	} catch {
		// Storage may be unavailable or corrupt. Start with the instance defaults.
		setUserSettings();
	}
	updateUserSettings();

	// Redirect the initial native landing page without tracking later navigation.
	if (isNative()) {
		const mapPath = getMapPath(config);
		if (untrack(() => url.pathname === "/") && mapPath !== "/") {
			throw redirect(307, mapPath);
		}
	}
};
