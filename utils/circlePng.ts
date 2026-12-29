import { crc32, deflateSync } from "node:zlib";

const SIZE = 64;
const RADIUS = SIZE / 2 - 1;
const PNG_START = Buffer.from("\x89PNG\r\n\x1a\n", "latin1");
const RGBA_8_BIT = [8, 6, 0, 0, 0];

function Uint32(value: number): Buffer {
	const bytes = Buffer.alloc(4);
	bytes.writeUInt32BE(value);
	return bytes;
}

function PngChunk(type: string, data: Buffer): Buffer {
	const body = Buffer.concat([Buffer.from(type), data]);
	return Buffer.concat([Uint32(data.length), body, Uint32(crc32(body))]);
}

function PixelRow(y: number, color: number[]): number[] {
	const center = (SIZE - 1) / 2;
	const pixels = Array.from({ length: SIZE }, (_, x) => {
		const distanceToEdge = RADIUS - Math.hypot(x - center, y - center);
		const opacity = Math.min(Math.max(distanceToEdge, 0), 1);
		return [...color, Math.round(opacity * 255)];
	});
	const noFilter = 0;
	return [noFilter, ...pixels.flat()];
}

export function CirclePng(hex: number): Buffer {
	const color = [hex >> 16, (hex >> 8) & 0xff, hex & 0xff];
	const rows = Array.from({ length: SIZE }, (_, y) => PixelRow(y, color)).flat();
	const header = Buffer.concat([Uint32(SIZE), Uint32(SIZE), Buffer.from(RGBA_8_BIT)]);

	return Buffer.concat([PNG_START, PngChunk("IHDR", header), PngChunk("IDAT", deflateSync(Buffer.from(rows))), PngChunk("IEND", Buffer.alloc(0))]);
}
