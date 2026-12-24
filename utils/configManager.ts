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
const MISSING_CACHE_TIME = 30 * 1000;

type CacheEntry = { config: ServerConfig | null; expires: number };
const cache = new Map<string, CacheEntry>();
const pending = new Map<string, Promise<ServerConfig | null>>();

// changes per server, so a read that started before one can't put the old config back in the cache
const versions = new Map<string, number>();

const reportedMissing = new Set<string>();

function SaveToCache(id: string, config: ServerConfig | null): void {
	if (config) reportedMissing.delete(id);
	cache.set(id, {
		config,
		expires: Date.now() + (config ? CACHE_TIME : MISSING_CACHE_TIME),
	});
}

function RemoveFromCache(id: string): void {
	cache.delete(id);
	pending.delete(id);
}

export async function UpdateServerConfig(
	id: string,
	newData: ServerSettings,
): Promise<boolean> {
	const { id: _id, isDevServer: _isDevServer, ...data } = newData as Partial<ServerConfig>;

	// an update with nothing in it makes the query fail
	if (Object.keys(data).length === 0) return true;

	versions.set(id, (versions.get(id) ?? 0) + 1);
	try {
		const [row] = await db.insert(serverConfigTable)
			.values({
				id,
				...data
			})
			.onConflictDoUpdate({
				target: [serverConfigTable.id],
				set: data
			})
			.returning();

		if (row) SaveToCache(id, row);
		else RemoveFromCache(id);
		return true;
	} catch (err: unknown) {
		RemoveFromCache(id);
		console.error("Error upserting server config:", SafeError(err));
		return false;
	}
}

export async function GetFullServerConfig(id: string, force = false): Promise<ServerConfig | null> {
	const cached = cache.get(id);
	if (!force && cached && cached.expires > Date.now()) {
		return cached.config ? { ...cached.config } : null;
	}

	let request = pending.get(id);
	if (!request || force) {
		const version = versions.get(id);
		request = (async () => {
			try {
				const result = await db
					.select()
					.from(serverConfigTable)
					.where(eq(serverConfigTable.id, id))
					.limit(1);
				const config = result.length > 0 ? result[0] : null;
				if (versions.get(id) === version) SaveToCache(id, config);
				return config;
			} catch (error) {
				console.error("Error getting server config:", SafeError(error));
				return force ? null : (cached?.config ?? null);
			} finally {
				pending.delete(id);
			}
		})();
		pending.set(id, request);
	}

	const config = await request;
	return config ? { ...config } : null;
}

export async function GetServerConfig<K extends ServerConfigKey>(id: string, key: K, force = false): Promise<ServerConfig[K] | null> {
	const config = await GetFullServerConfig(id, force);
	if (!config && !reportedMissing.has(id)) {
		reportedMissing.add(id);
		console.error(`Server config not found for ID: ${id}`);
	}
	return config?.[key] ?? null;
}

export async function FindAllNonNullKeysConfig(key: ServerConfigKey): Promise<ServerConfig[]> {
	try {
		return await db.select().from(serverConfigTable).where(isNotNull(serverConfigTable[key]));
	} catch (error) {
		console.error("Error finding all non-null keys:", SafeError(error));
		return [];
	}
}
