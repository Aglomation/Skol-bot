export const Sum = (numbers: number[]): number => numbers.reduce((total, number) => total + number, 0);

/** Splits a list into pieces of the given size, the last one can be shorter */
export function Chunk<T>(items: T[], size: number): T[][] {
	const chunks: T[][] = [];
	for (let start = 0; start < items.length; start += size) chunks.push(items.slice(start, start + size));
	return chunks;
}
