import { eq, isNotNull } from "drizzle-orm";
import { db } from "../db/client.js";
import { serverConfigTable } from "../db/schema.js";
import { SafeError } from "./errorText.js";

export type ServerConfig = typeof serverConfigTable.$inferSelect;
export type ServerConfigKey = keyof ServerConfig;

// What the commands are allowed to change, isDevServer and the id are only changed in the database by hand
export type ServerSettings = Partial<Omit<ServerConfig, "id" | "isDevServer">>;

// Cache so we dont hit the database on every message/voice update
// Everything that changes the config goes through here so the cache updates itself
// The time is only a backup for when someone edits the database directly
const CACHE_TIME = 60 * 60 * 1000;
const MISSING_CACHE_TIME = 30 * 1000;

type CacheEntry = { config: ServerConfig | null; expires: number };
const cache = new Map<string, CacheEntry>();
const pending = new Map<string, Promise<ServerConfig | null>>();

// counts the changes per server, a read that started before a change mustn't put the old config back in the cache
const versions = new Map<string, number>();

// servers that were reported as having no config, so it's in the console once and not on every message
const reportedMissing = new Set<string>();

function SaveToCache(id: string, config: ServerConfig | null): void {
	if (config) reportedMissing.delete(id);
	cache.set(id, {
		config,
		expires: Date.now() + (config ? CACHE_TIME : MISSING_CACHE_TIME),
	});
}

/**
 * Clear the cached config
 * @param id The server to clear, leave empty to clear all of them
 */
export function ClearServerConfigCache(id?: string): void {
	if (id === undefined) {
		cache.clear();
		pending.clear();
		return;
	}
	cache.delete(id);
	pending.delete(id);
}

/**
 * Update a server config, if not exist make one
 * The id and isDevServer are never changed here, whatever is passed in
 * @returns false if the database failed
 */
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

		// put the new config in the cache
		if (row) SaveToCache(id, row);
		else ClearServerConfigCache(id);
		return true;
	} catch (err: unknown) {
		ClearServerConfigCache(id);
		console.error("Error upserting server config:", SafeError(err));
		return false;
	}
}

/**
 * Get a single server config
 * @param id The ID of the server config to retrieve
 * @param force Skip the cache and get the latest from the database
 * @returns The server config object, or null if not found
 */
export async function GetFullServerConfig(id: string, force = false): Promise<ServerConfig | null> {
	const cached = cache.get(id);
	if (!force && cached && cached.expires > Date.now()) {
		return cached.config ? { ...cached.config } : null;
	}

	// if its already being fetched, wait for that one instead of sending another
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
				// changed while this was read, the change already put the new config in the cache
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

/**
 * Get one value from a server config, the type follows the key (a channel id is a string, isDevServer a boolean)
 * @param force Skip the cache and get the latest from the database
 */
export async function GetServerConfig<K extends ServerConfigKey>(id: string, key: K, force = false): Promise<ServerConfig[K] | null> {
	try {
		const serverConfig = await GetFullServerConfig(id, force);
		if (!serverConfig) {
			if (!reportedMissing.has(id)) {
				reportedMissing.add(id);
				console.error(`Server config not found for ID: ${id}`);
			}
			return null;
		}
		return serverConfig[key] ?? null;
	} catch (error) {
		console.error("Error getting value by key:", SafeError(error));
		return null;
	}
}

/**
 * Find all server configs that have a value in a specific field
 * @param key The field to look at
 * @returns An array of server configs that have a value there
 */
export async function FindAllNonNullKeysConfig(
	key: ServerConfigKey,
): Promise<ServerConfig[]> {
	try {
		const result = await db
			.select()
			.from(serverConfigTable)
			.where(isNotNull(serverConfigTable[key]));
		return result.length > 0 ? result : [];
	} catch (error) {
		console.error("Error finding all non-null keys:", SafeError(error));
		return [];
	}
}
