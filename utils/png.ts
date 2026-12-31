import { crc32, deflateSync } from "node:zlib";
import { Clamp } from "./numbers.js";

export const PNG_SIZE = 64;
const PNG_START = Buffer.from("\x89PNG\r\n\x1a\n", "latin1");
const RGBA_8_BIT = [8, 6, 0, 0, 0];
const NO_FILTER = 0;

function Uint32(value: number): Buffer {
	const bytes = Buffer.alloc(4);
	bytes.writeUInt32BE(value);
	return bytes;
}

function PngChunk(type: string, data: Buffer): Buffer {
	const body = Buffer.concat([Buffer.from(type), data]);
	return Buffer.concat([Uint32(data.length), body, Uint32(crc32(body))]);
}

/** A shape in one color, opacityAt says how much of each pixel it covers (0 to 1) */
export function DrawPng(hex: number, opacityAt: (x: number, y: number) => number): Buffer {
	const color = [hex >> 16, (hex >> 8) & 0xff, hex & 0xff];
	const range = Array.from({ length: PNG_SIZE }, (_, position) => position);
	const rows = range.flatMap((y) => [NO_FILTER, ...range.flatMap((x) => [...color, Math.round(Clamp(opacityAt(x, y), 0, 1) * 255)])]);
	const header = Buffer.concat([Uint32(PNG_SIZE), Uint32(PNG_SIZE), Buffer.from(RGBA_8_BIT)]);

	return Buffer.concat([PNG_START, PngChunk("IHDR", header), PngChunk("IDAT", deflateSync(Buffer.from(rows))), PngChunk("IEND", Buffer.alloc(0))]);
}
