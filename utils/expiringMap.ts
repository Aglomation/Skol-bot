export function ExpiringMap<T>(lifetimeMs: number) {
	const entries = new Map<string, { value: T; expires: number }>();

	const Get = (key: string): T | null => {
		const entry = entries.get(key);
		return entry && entry.expires > Date.now() ? entry.value : null;
	};

	const Save = (key: string, value: T): void => {
		for (const [old, { expires }] of entries) {
			if (expires <= Date.now()) entries.delete(old);
		}
		entries.set(key, { value, expires: Date.now() + lifetimeMs });
	};

	const Forget = (key: string): void => void entries.delete(key);

	const Take = (key: string): T | null => {
		const value = Get(key);
		Forget(key);
		return value;
	};

	return { Get, Save, Take, Forget };
}
