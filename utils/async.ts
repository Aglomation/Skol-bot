export const Wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export const Succeeded = (promise: Promise<unknown>): Promise<boolean> =>
	promise.then(
		() => true,
		() => false,
	);

export function OneAtATime() {
	const running = new Set<string>();

	return async <T>(key: string, whenBusy: T, run: () => Promise<T>): Promise<T> => {
		if (running.has(key)) return whenBusy;
		running.add(key);
		try {
			return await run();
		} finally {
			running.delete(key);
		}
	};
}

/** Things with the same key run one after another */
export function InOrder() {
	const last = new Map<string, Promise<unknown>>();

	return <T>(key: string, run: () => Promise<T>): Promise<T> => {
		const next = (last.get(key) ?? Promise.resolve()).then(run, run);
		last.set(key, next);
		const Forget = () => {
			if (last.get(key) === next) last.delete(key);
		};
		next.then(Forget, Forget);
		return next;
	};
}
