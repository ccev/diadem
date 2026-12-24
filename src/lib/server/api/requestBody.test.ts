import { decode, encode, ExtData } from "@msgpack/msgpack";
import { describe, expect, it, vi } from "vitest";

import { readRequestBody } from "@/lib/server/api/requestBody";
import { encodeRequestBody } from "@/lib/utils/requests";

vi.mock("@msgpack/msgpack", { spy: true });

function msgpackRequest(bytes: Uint8Array) {
	return new Request("http://localhost/api/forts", {
		method: "POST",
		body: bytes as BodyInit,
		headers: { "Content-Type": "application/msgpack" }
	});
}

function structuredRequest(body: unknown): Request {
	const encoded = encodeRequestBody(body);
	return new Request("http://localhost/api/pokemon", {
		method: "POST",
		body: encoded.body,
		headers: { "Content-Type": encoded.contentType }
	});
}

describe("readRequestBody", () => {
	it("decodes msgpack bodies", async () => {
		const body = await readRequestBody<{ minLat: number }>(structuredRequest({ minLat: 1.5 }));
		expect(body.minLat).toBe(1.5);
	});

	it("decodes json bodies", async () => {
		const request = new Request("http://localhost/api/pokemon", {
			method: "POST",
			body: JSON.stringify({ minLat: 1.5 }),
			headers: { "Content-Type": "application/json" }
		});
		expect((await readRequestBody<{ minLat: number }>(request)).minLat).toBe(1.5);
	});

	it("matches JSON serialization semantics", async () => {
		const body = await readRequestBody<{
			missing?: unknown;
			nullValue: null;
			infinite: null;
			items: null[];
		}>(
			structuredRequest({
				missing: undefined,
				nullValue: null,
				infinite: Infinity,
				items: [undefined, NaN]
			})
		);

		expect(body).toEqual({ nullValue: null, infinite: null, items: [null, null] });
	});

	it("keeps explicit nulls in json bodies", async () => {
		const request = new Request("http://localhost/api/pokemon", {
			method: "POST",
			body: JSON.stringify({ filter: null }),
			headers: { "Content-Type": "application/json" }
		});
		expect((await readRequestBody<{ filter: unknown }>(request)).filter).toBeNull();
	});

	it("rejects an oversized declared array without allocating for it", async () => {
		const request = msgpackRequest(new Uint8Array([0xdd, 0x01, 0xff, 0xff, 0xff]));
		await expect(readRequestBody(request)).rejects.toThrow(/maxArrayLength/);
	});

	it.each([
		["nested array32", [0x91, 0xdd, 0, 0, 0, 10]],
		["nested array16 missing a sibling", [0x92, 0xdc, 0, 2, 0, 0]],
		["map16 missing a value", [0xde, 0, 1, 0xa0]],
		["map32 missing a pair", [0xdf, 0, 0, 0, 2, 0xa0, 0]],
		["truncated string", [0xd9, 3, 0x61]],
		["truncated length", [0xdd, 0, 0]],
		["excessive depth", [...new Array(65).fill(0x91), 0]]
	] as const)("rejects %s before decoding", async (_, bytes) => {
		vi.mocked(decode).mockClear();
		await expect(readRequestBody(msgpackRequest(new Uint8Array(bytes)))).rejects.toThrow();
		expect(decode).not.toHaveBeenCalled();
	});

	it("skips scalar payloads and accepts valid large containers", async () => {
		const bytes = new Uint8Array([0xdd, 0xde, 0xff]);
		const body = {
			arr: Array.from({ length: 16 }, (_, i) => i),
			map: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i, i])),
			values: [true, false, null, -2, -500, 300, 123456, 2 ** 40, 0.125],
			strings: ["x".repeat(32), "y".repeat(256), "z".repeat(65536)],
			binary: bytes,
			extension: new ExtData(1, bytes),
			timestamp: new Date("2025-01-01T00:00:00Z")
		};
		await expect(readRequestBody(msgpackRequest(encode(body)))).resolves.toEqual(
			JSON.parse(JSON.stringify(body))
		);
	});

	it("allows an array32 with exactly one byte per item", async () => {
		const bytes = new Uint8Array(5 + 65_536);
		bytes.set([0xdd, 0, 1, 0, 0]);
		await expect(readRequestBody(msgpackRequest(bytes))).resolves.toHaveLength(65_536);
	});

	it("rejects an oversized content length", async () => {
		const request = new Request("http://localhost/api/pokemon", {
			method: "POST",
			body: "{}",
			headers: {
				"Content-Length": String(512 * 1024 + 1),
				"Content-Type": "application/json"
			}
		});
		await expect(readRequestBody(request)).rejects.toThrow(/too large/);
	});

	it("refuses an oversized body that declares no length", async () => {
		const stream = new ReadableStream<Uint8Array>({
			start(controller) {
				for (let i = 0; i < 24; i++) controller.enqueue(new Uint8Array(64 * 1024));
				controller.close();
			}
		});
		const request = new Request("http://localhost/api/pokemon", {
			method: "POST",
			body: stream,
			headers: { "Content-Type": "application/msgpack" },
			duplex: "half"
		} as RequestInit & { duplex: "half" });
		await expect(readRequestBody(request)).rejects.toThrow(/too large/);
	});

	it("rejects a deeply nested json body", async () => {
		const request = new Request("http://localhost/api/pokemon", {
			method: "POST",
			body: `{"filter":${"[".repeat(5000)}${"]".repeat(5000)}}`,
			headers: { "Content-Type": "application/json" }
		});
		await expect(readRequestBody(request)).rejects.toThrow(/nested too deeply/);
	});

	it("rejects a body nested past the depth limit", async () => {
		let nested: unknown = 1;
		for (let i = 0; i < 80; i++) nested = { a: nested };
		await expect(readRequestBody(structuredRequest(nested))).rejects.toThrow(/nested too deeply/);
	});
});
