export function RateLimit(windowMs: number, limit = 1) {
	const uses = new Map<string, number[]>();

	const Recent = (key: string): number[] => (uses.get(key) ?? []).filter((time) => Date.now() - time < windowMs);

	const FreeAt = (key: string): number | null => {
		const recent = Recent(key);
		return recent.length < limit ? null : recent[recent.length - limit] + windowMs;
	};

	const Use = (key: string): void => {
		for (const old of uses.keys()) {
			if (Recent(old).length === 0) uses.delete(old);
		}
		uses.set(key, [...Recent(key), Date.now()]);
	};

	const Try = (key: string): boolean => {
		if (FreeAt(key) !== null) return false;
		Use(key);
		return true;
	};

	return { FreeAt, Use, Try, Forget: (key: string) => void uses.delete(key) };
}
