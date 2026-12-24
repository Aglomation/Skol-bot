export const Sum = (numbers: number[]): number => numbers.reduce((total, number) => total + number, 0);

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
