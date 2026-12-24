import { eq, isNotNull } from "drizzle-orm";
import { db } from "../db/client.js";
import { serverConfigTable } from "../db/schema.js";
import { HOUR_MS } from "./duration.js";
import { SafeError } from "./errorText.js";

type ServerConfig = typeof serverConfigTable.$inferSelect;
export type ServerConfigKey = keyof ServerConfig;

// isDevServer is only changed in the database by hand
export type ServerSettings = Partial<Omit<ServerConfig, "id" | "isDevServer">>;

// changes made here update the cache right away, this is for edits directly in the database
const CACHE_TIME = HOUR_MS;

type CacheEntry = { config: ServerConfig | null; expires: number };
const cache = new Map<string, CacheEntry>();

function SaveToCache(id: string, config: ServerConfig | null): void {
	cache.set(id, { config, expires: Date.now() + CACHE_TIME });
}

export async function UpdateServerConfig(
	id: string,
	newData: ServerSettings,
): Promise<boolean> {
	try {
		const [row] = await db.insert(serverConfigTable)
			.values({
				id,
				...newData
			})
			.onConflictDoUpdate({
				target: [serverConfigTable.id],
				set: newData
			})
			.returning();

		SaveToCache(id, row);
		return true;
	} catch (err: unknown) {
		console.error("Error upserting server config:", SafeError(err));
		return false;
	}
}

export async function GetFullServerConfig(id: string, force = false): Promise<ServerConfig | null> {
	const cached = cache.get(id);
	if (!force && cached && cached.expires > Date.now()) return cached.config;

	try {
		const result = await db
			.select()
			.from(serverConfigTable)
			.where(eq(serverConfigTable.id, id))
			.limit(1);
		const config = result[0] ?? null;
		SaveToCache(id, config);
		return config;
	} catch (error) {
		console.error("Error getting server config:", SafeError(error));
		return force ? null : (cached?.config ?? null);
	}
}

export async function GetServerConfig<K extends ServerConfigKey>(id: string, key: K): Promise<ServerConfig[K] | null> {
	return (await GetFullServerConfig(id))?.[key] ?? null;
}

export async function FindAllNonNullKeysConfig(key: ServerConfigKey): Promise<ServerConfig[]> {
	return await db.select().from(serverConfigTable).where(isNotNull(serverConfigTable[key]));
}
