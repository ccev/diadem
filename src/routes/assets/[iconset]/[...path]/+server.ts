import sharp from "@/lib/server/sharp";
import { ALLOWED_FORMATS, ALLOWED_WIDTHS } from "@/lib/services/assets";
import { getClientConfig } from "@/lib/services/config/config.server";
import { cacheHttpHeaders } from "@/lib/utils/apiUtils.server";
import { getLogger } from "@/lib/utils/logger";
import { error } from "@sveltejs/kit";

const log = getLogger("uicons");
const ICON_PATH = /^(?:[a-z0-9_-]+\/)+[a-z0-9_-]+\.(?:png|webp|jpe?g|gif|avif)$/i;

export async function GET({ params, fetch, url }) {
	const start = performance.now();
	const config = getClientConfig();

	const width = url.searchParams.get("w");
	const formatParam = url.searchParams.get("format");
	const iconSetId = params.iconset;
	const iconPath = params.path;

	if (width && !ALLOWED_WIDTHS.includes(width)) {
		error(401, "Invalid width");
	}

	let format: (typeof ALLOWED_FORMATS)[number] = "webp";
	if (formatParam && ALLOWED_FORMATS.includes(formatParam as typeof format)) {
		format = formatParam as typeof format;
	}

	const iconSet = config.uiconSets.find((s) => s.id === iconSetId);
	if (!iconSet) {
		error(404, "Unknown Icon Set");
	}

	if (!ICON_PATH.test(iconPath)) {
		error(400, "Invalid icon path");
	}
	const iconUrl = iconSet.url.replace(/\/+$/, "") + "/" + iconPath;

	try {
		const res = await fetch(iconUrl, { redirect: "error", signal: AbortSignal.timeout(30_000) });
		if (!res.ok) {
			error(500, "Fetching image failed");
		}
		const fetchDone = performance.now();

		let sharpImage = sharp(Buffer.from(await res.arrayBuffer()));
		if (width) {
			sharpImage = sharpImage.resize({
				width: Number(width),
				withoutEnlargement: false
			});
		}

		if (format === "webp") {
			sharpImage = sharpImage.webp();
		} else if (format === "png") {
			sharpImage = sharpImage.png();
		}
		const outBuf = await sharpImage.toBuffer();

		log.info(
			"[%s] Serving icon %s (width=%s) / fetch: %fms + optimizing: %fms",
			iconSetId,
			iconPath,
			width ?? "original",
			(fetchDone - start).toFixed(),
			(performance.now() - fetchDone).toFixed(1)
		);

		return new Response(new Uint8Array(outBuf), {
			headers: {
				...cacheHttpHeaders(),
				"Content-Type": "image/" + format
			}
		});
	} catch (err) {
		log.error(
			"[%s] Processing uicon %s (width=%s) failed: %s",
			iconSetId,
			iconPath,
			width ?? "original",
			err
		);
		return new Response("error processing image", { status: 500 });
	}
}
