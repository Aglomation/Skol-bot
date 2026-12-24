import { Clamp } from "./numbers.js";

export const Sum = (numbers: number[]): number => numbers.reduce((total, number) => total + number, 0);

export function GetPage<T>(items: T[], wantedPage: number, size: number): { shown: T[]; start: number; page: number; pageCount: number } {
	const pageCount = Math.ceil(items.length / size) || 1;
	const page = Clamp(wantedPage, 1, pageCount);
	const start = (page - 1) * size;
	return { shown: items.slice(start, start + size), start, page, pageCount };
}

export function Tally<T>(items: T[]): [T, number][] {
	const counts = new Map<T, number>();
	for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
	return [...counts].sort(([, a], [, b]) => b - a);
}

export function Chunk<T>(items: T[], size: number): T[][] {
	const chunks: T[][] = [];
	for (let start = 0; start < items.length; start += size) chunks.push(items.slice(start, start + size));
	return chunks;
}
