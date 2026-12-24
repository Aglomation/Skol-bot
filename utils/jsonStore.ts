import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const stores: (() => Promise<void>)[] = [];

export async function FlushStores(): Promise<void> {
	await Promise.all(stores.map((pending) => pending()));
}

/** Get always gives the same object, change it and call Save */
export function CreateJsonStore<T>(file: string, createEmpty: () => T, upgrade: (saved: T) => T = (saved) => saved) {
	let loading: Promise<T> | null = null;
	let saving: Promise<void> = Promise.resolve();

	async function Load(): Promise<T> {
		try {
			return upgrade(JSON.parse(await readFile(file, "utf-8")) as T);
		} catch (error) {
			if (error instanceof Error && "code" in error && error.code === "ENOENT") {
				// after an update this means the cache volume wasn't kept
				console.log(`${file} doesn't exist yet, starting empty.`);
			} else {
				console.error(`Could not read ${file}, it was kept as ${file}.corrupt:`, error);
				await rename(file, `${file}.corrupt`).catch(() => null);
			}
			return createEmpty();
		}
	}

	const Get = (): Promise<T> => (loading ??= Load());

	async function Write(): Promise<void> {
		const data = await Get();
		await mkdir(dirname(file), { recursive: true });
		await writeFile(`${file}.tmp`, JSON.stringify(data));
		await rename(`${file}.tmp`, file);
	}

	const Save = (replacement?: T): Promise<void> => {
		if (replacement !== undefined) loading = Promise.resolve(replacement);
		saving = saving.then(Write).catch((error) => console.error(`Could not save ${file}:`, error));
		return saving;
	};

	stores.push(() => saving);
	return { Get, Save };
}
