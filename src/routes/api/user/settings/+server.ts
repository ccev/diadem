import { getUserSettings, setUserSettings } from "@/lib/server/db/internal/repository";
import { readRequestBody } from "@/lib/server/api/requestBody";
import { allowSettingsWrite } from "@/lib/server/api/settingsRateLimit";
import { respond } from "@/lib/server/api/respond";
import { getClientConfig } from "@/lib/services/config/config.server";

export async function POST({ locals, request }) {
	if (!locals.user) {
		return respond(request, { error: "Not logged in" }, { status: 401 });
	}

	if (!(await allowSettingsWrite(locals.user.id))) {
		return respond(request, { error: "Too many requests" }, { status: 429 });
	}

	let settings: unknown;
	try {
		settings = await readRequestBody(request);
	} catch {
		return respond(request, { error: "Invalid body" }, { status: 400 });
	}
	if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
		return respond(request, { error: "Invalid body" }, { status: 400 });
	}

	await setUserSettings(locals.user.id, settings);
	return respond(request, { error: null });
}

export async function GET({ locals, request, url }) {
	const initial = url.searchParams.has("initial");
	if (!locals.user && !initial) {
		return respond(request, { error: "Not logged in", result: {} }, { status: 401 });
	}

	const saved = locals.user ? await getUserSettings(locals.user.id) : null;
	if (!saved && !initial) return respond(request, { error: "No data", result: {} });
	const result = (typeof saved === "string" ? JSON.parse(saved) : saved) ?? {};

	// Guests can request a starting position without reading any account settings.
	if (initial && !result.mapPosition?.center && getClientConfig().general.centerOnIp !== false) {
		const lat = Number(request.headers.get("cf-iplatitude")?.trim() || NaN);
		const lng = Number(request.headers.get("cf-iplongitude")?.trim() || NaN);
		if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
			return respond(request, { result, initialCenter: { lat, lng } });
		}
	}
	return respond(request, { result });
}
