import { getFortPhotoLikes, type FortImage } from "@/lib/mapObjects/mapObjectTypes";

export type FortData = {
	id: string;
	lat: number;
	lon: number;
	name?: string;
	url?: string;
	images?: FortImage[];
	description?: string;
	type: "p" | "g";
	partner_id?: string;
	sponsor_id?: number;
	updated: number;
	last_modified_timestamp?: number;
	first_seen_timestamp: number;
};

export type WayfarerGymCandidate = { fort: FortData; score: number };

export type WayfarerFortsRequest = {
	cellIds: string[];
	countsOnly?: boolean;
	nextGymsOnly?: boolean;
};

export type WayfarerFortsResponse = {
	pokestopCounts: Record<string, number>;
	gymCounts: Record<string, number>;
	forts: FortData[];
	nextGyms?: Record<string, WayfarerGymCandidate[]>;
};

export function getFortPhotoScore(images: readonly FortImage[]) {
	return images.length + getFortPhotoLikes(images);
}

export function rankWayfarerGymCandidates(forts: readonly FortData[]): WayfarerGymCandidate[] {
	const candidates: (WayfarerGymCandidate & { oldestPhotoMs: number })[] = [];

	for (const fort of forts) {
		const { images } = fort;
		if (fort.type !== "p" || !images?.length) continue;

		let oldestPhotoMs = Infinity;
		for (const photo of images) {
			const timestamp = photo.creation_timestamp_ms;
			if (!Number.isFinite(timestamp)) continue;
			oldestPhotoMs = Math.min(oldestPhotoMs, timestamp);
		}

		candidates.push({ fort, score: getFortPhotoScore(images), oldestPhotoMs });
	}

	candidates.sort((left, right) => {
		const byScore = right.score - left.score;
		const byOldestPhoto = left.oldestPhotoMs - right.oldestPhotoMs;
		return byScore || byOldestPhoto || left.fort.id.localeCompare(right.fort.id);
	});

	const topCandidates = candidates.slice(0, 5);
	return topCandidates.map(({ fort, score }) => ({ fort, score }));
}
