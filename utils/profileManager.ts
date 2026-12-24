import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { userProfileTable } from "../db/schema.js";
import { SafeError } from "./errorText.js";
import { GetActiveBan } from "./moderationManager.js";

export const PROFILE_DUPLICATE = 1; // the email or verify code is already used by someone else
export const PROFILE_FAILED = 2;

// drizzle wraps the postgres error in its own, so the code is on the cause
const IsUniqueViolation = (error: unknown): boolean => (error as { cause?: { code?: string } }).cause?.code === "23505";

export async function UpdateProfile(
	discordId: string,
	serverId: string,
	newData: Partial<UserProfile>,
): Promise<number | null> {
	try {
		await db.insert(userProfileTable)
			.values({
				discordId,
				serverId,
				...newData,
			})
			.onConflictDoUpdate({
				target: [userProfileTable.discordId, userProfileTable.serverId],
				set: newData,
			});
	} catch (err: unknown) {
		if (IsUniqueViolation(err)) return PROFILE_DUPLICATE;

		console.error("Error upserting profile:", SafeError(err));
		return PROFILE_FAILED;
	}
	return null;
}

/** Throws if the database fails, for when that must not look the same as a user without a profile */
export async function GetProfileStrict(userId: string, serverId: string): Promise<UserProfile | null> {
	const result = await db
		.select()
		.from(userProfileTable)
		.where(and(eq(userProfileTable.discordId, userId), eq(userProfileTable.serverId, serverId)))
		.limit(1);
	return result[0] ?? null;
}

export async function GetProfile(userId: string, serverId: string): Promise<UserProfile | null> {
	try {
		return await GetProfileStrict(userId, serverId);
	} catch (error) {
		console.error("Error getting profile:", SafeError(error));
		return null;
	}
}

export async function FindByValue(
	key: UserProfileKey,
	value: string,
	serverId?: string,
): Promise<UserProfile | null> {
	const result = await db
		.select()
		.from(userProfileTable)
		.where(and(eq(userProfileTable[key], value), serverId ? eq(userProfileTable.serverId, serverId) : undefined))
		.limit(1);
	return result[0] ?? null;
}

export async function FindAllNonNullKeys(
	key: UserProfileKey,
	serverId: string,
): Promise<UserProfile[]> {
	return await db
		.select()
		.from(userProfileTable)
		.where(and(isNotNull(userProfileTable[key]), eq(userProfileTable.serverId, serverId)));
}

/** True if the moderation history was kept. Throws if the database fails, so nobody is told their data is gone when it isn't */
export async function DeletePersonalData(userId: string, serverId: string): Promise<boolean> {
	const isTheirs = and(eq(userProfileTable.discordId, userId), eq(userProfileTable.serverId, serverId));

	// the email stays during a ban, so they can't verify a new account with it
	if (GetActiveBan(await GetProfileStrict(userId, serverId))) {
		await db.update(userProfileTable)
			.set({ verifycode: null, birthday: null })
			.where(isTheirs);
		return true;
	}

	// checked in the same query, so a case that is added at the same moment can't be deleted with it
	const deleted = await db.delete(userProfileTable)
		.where(and(isTheirs, sql`jsonb_array_length(${userProfileTable.moderation}) = 0`))
		.returning({ id: userProfileTable.id });
	if (deleted.length > 0) return false;

	const kept = await db.update(userProfileTable)
		.set({ email: null, verifycode: null, birthday: null })
		.where(isTheirs)
		.returning({ id: userProfileTable.id });
	return kept.length > 0;
}
