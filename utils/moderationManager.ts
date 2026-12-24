import { and, eq, or, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import type { ModAction, ModActionType } from "../db/schema.js";
import { userProfileTable } from "../db/schema.js";
import { DAY_MS } from "./duration.js";
import { SafeError } from "./errorText.js";
import { ExpiringMap } from "./expiringMap.js";
import { Clamp } from "./numbers.js";

export type { ModAction, ModActionType };

type HasModeration = { moderation?: ModAction[] | null } | null | undefined;

export type NumberedAction = { number: number; action: ModAction };
export type ServerAction = NumberedAction & { userId: string };
export type ModProfile = { userId: string; moderation: ModAction[] };

export const Numbered = (profile: HasModeration): NumberedAction[] => (profile?.moderation ?? []).map((action, index) => ({ number: index + 1, action }));

export function UntilFromDuration(duration: number): number | null {
	return Number.isFinite(duration) ? Date.now() + duration : null;
}

// discord allows 28 days at most, a longer mute is refreshed before it runs out
const MAX_TIMEOUT_MS = 28 * DAY_MS - 1000;

export function TimeoutLength(until: number | null | undefined): number {
	if (until == null) return MAX_TIMEOUT_MS;
	return Clamp(until - Date.now(), 1000, MAX_TIMEOUT_MS);
}

export async function AddModAction(
	discordId: string,
	serverId: string,
	{ dm = true, ...action }: Omit<ModAction, "at">,
): Promise<number | null> {
	const entry: ModAction = { at: Date.now(), ...action, ...(dm ? {} : { dm }) };

	try {
		// one query, so two mods at the same time can't overwrite each other
		const [row] = await db.insert(userProfileTable)
			.values({ discordId, serverId, moderation: [entry] })
			.onConflictDoUpdate({
				target: [userProfileTable.discordId, userProfileTable.serverId],
				set: { moderation: sql`${userProfileTable.moderation} || ${JSON.stringify([entry])}::jsonb` },
			})
			.returning({ count: sql<number>`jsonb_array_length(${userProfileTable.moderation})` });

		return Number(row.count);
	} catch (error) {
		console.error("Error adding mod action:", SafeError(error));
		return null;
	}
}

export async function VoidModAction(
	discordId: string,
	serverId: string,
	number: number,
	by: string,
	reason: string,
): Promise<boolean> {
	const index = number - 1;
	const patch = { voided: { by, at: Date.now(), reason } };

	try {
		const result = await db.update(userProfileTable)
			.set({
				moderation: sql`jsonb_set(${userProfileTable.moderation}, ARRAY[${index}::text], (${userProfileTable.moderation} -> ${index}::int) || ${JSON.stringify(patch)}::jsonb)`,
			})
			.where(and(
				eq(userProfileTable.discordId, discordId),
				eq(userProfileTable.serverId, serverId),
				sql`jsonb_array_length(${userProfileTable.moderation}) > ${index}::int`,
				sql`NOT (${userProfileTable.moderation} -> ${index}::int) ? 'voided'`,
			))
			.returning({ id: userProfileTable.id });

		return result.length > 0;
	} catch (error) {
		console.error("Error voiding mod action:", SafeError(error));
		return false;
	}
}

export async function GetModProfiles(
	serverId: string,
	types?: ModActionType[],
): Promise<ModProfile[]> {
	try {
		const hasType = types?.length
			? or(...types.map((type) => sql`${userProfileTable.moderation} @> ${JSON.stringify([{ type }])}::jsonb`))
			: undefined;

		return await db
			.select({ userId: userProfileTable.discordId, moderation: userProfileTable.moderation })
			.from(userProfileTable)
			.where(and(
				eq(userProfileTable.serverId, serverId),
				sql`jsonb_array_length(${userProfileTable.moderation}) > 0`,
				hasType,
			));
	} catch (error) {
		console.error("Error getting mod profiles:", SafeError(error));
		return [];
	}
}

export const FlattenActions = (profiles: ModProfile[]): ServerAction[] =>
	profiles.flatMap((profile) => Numbered(profile).map((entry) => ({ ...entry, userId: profile.userId }))).sort((a, b) => b.action.at - a.action.at);

function FindActive(profile: HasModeration, start: ModActionType, end: ModActionType): NumberedAction | null {
	const last = Numbered(profile)
		.filter(({ action }) => !action.voided && (action.type === start || action.type === end))
		.at(-1);
	if (last?.action.type !== start) return null;

	const { until } = last.action;
	return until == null || until > Date.now() ? last : null;
}

export const GetActiveMute = (profile: HasModeration): NumberedAction | null => FindActive(profile, "mute", "unmute");

export const GetActiveBan = (profile: HasModeration): NumberedAction | null => FindActive(profile, "softban", "unban");

// noted before the bot changes a timeout, so guildMemberUpdate doesn't save it a second time
const botTimeoutChanges = ExpiringMap<true>(30 * 1000);

export const NoteBotTimeoutChange = (guildId: string, userId: string): void => botTimeoutChanges.Save(`${guildId}:${userId}`, true);

export const IsBotTimeoutChange = (guildId: string, userId: string): boolean => botTimeoutChanges.Get(`${guildId}:${userId}`) !== null;
