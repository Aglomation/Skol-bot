/** Lets a key through a number of times per window, like one ticket every 5 minutes */
export function RateLimit(windowMs: number, limit = 1) {
	const uses = new Map<string, number[]>();

	const Recent = (key: string): number[] => (uses.get(key) ?? []).filter((time) => Date.now() - time < windowMs);

	/** @returns when the key can be used again, null if it can now */
	const FreeAt = (key: string): number | null => {
		const recent = Recent(key);
		return recent.length < limit ? null : recent[recent.length - limit] + windowMs;
	};

	const Use = (key: string): void => {
		// old keys go, so the map doesn't only grow
		for (const old of uses.keys()) {
			if (Recent(old).length === 0) uses.delete(old);
		}
		uses.set(key, [...Recent(key), Date.now()]);
	};

	/** Uses it if there is room, @returns false if there isn't */
	const Try = (key: string): boolean => {
		if (FreeAt(key) !== null) return false;
		Use(key);
		return true;
	};

	return { FreeAt, Use, Try, Forget: (key: string) => void uses.delete(key) };
}
