import { decode } from "@msgpack/msgpack";

const MSGPACK_CONTENT_TYPE = "application/msgpack";

const DECODE_LIMITS = {
	maxArrayLength: 100_000,
	maxMapLength: 100_000,
	maxStrLength: 512 * 1024,
	maxBinLength: 512 * 1024,
	maxExtLength: 512 * 1024
};
const MAX_DEPTH = 64;
const MAX_BODY_BYTES = 512 * 1024;

export async function readRequestBody<T>(request: Request): Promise<T> {
	const contentType = request.headers.get("Content-Type")?.split(";", 1)[0]?.toLowerCase();
	const raw = await readCapped(request);
	const json =
		contentType === MSGPACK_CONTENT_TYPE
			? JSON.stringify(decodeMsgpack(raw))
			: new TextDecoder().decode(raw);
	const body = JSON.parse(json);
	checkDepth(body, 0);
	return body as T;
}

// The decoder reserves each array as soon as it sees its header. Walk the wire format
// first, using only the bounded call stack, so nested lengths can't multiply allocations.
function decodeMsgpack(raw: Uint8Array) {
	const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
	let offset = 0;

	function readLength(bytes: number) {
		const start = offset;
		offset += bytes;
		if (bytes === 1) return view.getUint8(start);
		if (bytes === 2) return view.getUint16(start);
		return view.getUint32(start);
	}

	function scan(count: number, depth: number) {
		if (depth > MAX_DEPTH) throw new Error("Request body nested too deeply");
		// Each value, including each map key, needs at least one byte.
		if (count > raw.byteLength - offset) throw new Error("Invalid MessagePack item count");

		for (let i = 0; i < count; i++) {
			const tag = view.getUint8(offset++);
			if (tag < 0x80 || tag >= 0xe0) continue; // fixint
			if (tag < 0x90) {
				scan((tag & 0x0f) * 2, depth + 1); // fixmap
			} else if (tag < 0xa0) {
				scan(tag & 0x0f, depth + 1); // fixarray
			} else if (tag < 0xc0) {
				offset += tag & 0x1f; // fixstr
			} else if (tag <= 0xc3) {
				if (tag === 0xc1) throw new Error("Invalid MessagePack tag");
				// nil and booleans have no payload
			} else if (tag <= 0xc9 || (tag >= 0xd9 && tag <= 0xdb)) {
				// bin, ext and str each have 8-, 16- and 32-bit length variants.
				const base = tag >= 0xd9 ? 0xd9 : tag >= 0xc7 ? 0xc7 : 0xc4;
				const size = readLength(1 << (tag - base));
				offset += size + (base === 0xc7 ? 1 : 0); // ext type byte
			} else if (tag <= 0xcb) {
				offset += tag === 0xca ? 4 : 8; // floats
			} else if (tag <= 0xd3) {
				offset += 1 << (tag & 3); // unsigned and signed integers
			} else if (tag <= 0xd8) {
				offset += 1 + (1 << (tag - 0xd4)); // fixext type and data
			} else {
				const size = readLength(tag === 0xdc || tag === 0xde ? 2 : 4);
				const isMap = tag >= 0xde;
				const limit = isMap ? "maxMapLength" : "maxArrayLength";
				if (size > DECODE_LIMITS[limit]) throw new Error(`Exceeded ${limit}`);
				scan(isMap ? size * 2 : size, depth + 1);
			}
		}
	}

	scan(1, 0);
	if (offset !== raw.byteLength) throw new Error("Invalid MessagePack length");
	return decode(raw, DECODE_LIMITS);
}

async function readCapped(request: Request): Promise<Uint8Array> {
	const declared = Number(request.headers.get("Content-Length"));
	if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
		throw new Error("Request body too large");
	}

	const reader = request.body?.getReader();
	if (!reader) return new Uint8Array();

	const chunks: Uint8Array[] = [];
	let size = 0;
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > MAX_BODY_BYTES) {
			await reader.cancel();
			throw new Error("Request body too large");
		}
		chunks.push(value);
	}

	const body = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		body.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return body;
}

function checkDepth(value: unknown, depth: number): void {
	if (!value || typeof value !== "object") return;
	if (depth >= MAX_DEPTH) throw new Error("Request body nested too deeply");

	if (Array.isArray(value)) {
		for (const item of value) checkDepth(item, depth + 1);
		return;
	}
	for (const entry of Object.values(value)) checkDepth(entry, depth + 1);
}
