import type { Client, Guild } from "discord.js";
import { PRIVACY_PREFERENCE } from "../db/schema.js";
import { SafeError } from "../utils/errorText.js";
import { GetActiveBan } from "../utils/moderationManager.js";
import { DeletePersonalData, FindAllNonNullKeys, UpdateProfile } from "../utils/profileManager.js";
import { RemoveUserDeadlines } from "./deadlines.js";
import { RemoveUserFromGiveaways } from "./giveaway.js";
import { RemoveUserFromLfg } from "./lfg.js";
import { RemoveUserPolls } from "./poll.js";
import { DeleteListener } from "./radio/listeners.js";
import { RemoveUserReminders } from "./reminders.js";
import { RemoveUserStarboard } from "./starboard.js";

/** What the choices of /privacy options are called */
export const PRIVACY_LABELS: Record<number, string> = {
	[PRIVACY_PREFERENCE.KEEP_ALL]: "Keep everything",
	[PRIVACY_PREFERENCE.DELETE_OPTIONAL]: "Delete everything but my email (default)",
	[PRIVACY_PREFERENCE.DELETE_ALL]: "Delete everything, verify again to come back",
};

/**
 * Deletes everything the bot saved about a member, except the moderation history (the privacy policy allows keeping it)
 * Used by /privacy deleteme and when someone who picked "delete everything" leaves
 * Throws if the database fails, so nobody is told their data is gone when it isn't
 * @returns true if the moderation history was kept
 */
export async function DeleteMemberData(client: Client, guildId: string, userId: string): Promise<boolean> {
	const keptHistory = await DeletePersonalData(userId, guildId);
	await DeleteOptionalData(client, guildId, userId);
	return keptHistory;
}

/**
 * Deletes what the features saved about a member, everything outside the profile
 * The birthday is in the profile, so it isn't deleted here
 */
export async function DeleteOptionalData(client: Client, guildId: string, userId: string): Promise<void> {
	await RemoveUserFromLfg(client, guildId, userId);
	await RemoveUserFromGiveaways(guildId, userId);
	await RemoveUserReminders(guildId, userId);
	await RemoveUserDeadlines(guildId, userId);
	await RemoveUserStarboard(client, guildId, userId);
	await RemoveUserPolls(guildId, userId);
	await DeleteListener(guildId, userId);
}

/**
 * Does what the member picked in /privacy options, for someone who left
 * Without a profile they never picked, so the default is used
 * While a ban is active the email stays (DeletePersonalData keeps it), the daily cleanup deletes it once the ban is over
 */
export async function ApplyLeavePreference(client: Client, guildId: string, userId: string, profile: UserProfile | null): Promise<void> {
	switch (profile?.privacyOption || PRIVACY_PREFERENCE.DELETE_OPTIONAL) {
		case PRIVACY_PREFERENCE.DELETE_ALL:
			await DeleteMemberData(client, guildId, userId);
			break;
		case PRIVACY_PREFERENCE.DELETE_OPTIONAL:
			// everything but the email and verify code, so they don't have to verify again if they come back
			if (profile && profile.birthday !== null) await UpdateProfile(userId, guildId, { birthday: null });
			await DeleteOptionalData(client, guildId, userId);
			break;
	}
}

// a member list that is this much smaller than discord's count is probably missing people, nothing is deleted then
const MIN_FETCHED_SHARE = 0.95;

/**
 * Applies the leave preference to everyone who isn't in the server anymore but still has data that should be gone
 * Catches the members that left while the bot was offline, and emails kept for a ban that has ended
 */
export async function CleanUpLeftMembers(guild: Guild): Promise<void> {
	let memberIds: Set<string>;
	try {
		const members = await guild.members.fetch();
		if (members.size < guild.memberCount * MIN_FETCHED_SHARE) return;
		memberIds = new Set(members.keys());
	} catch (error) {
		console.error("Could not fetch the members for the privacy cleanup:", SafeError(error));
		return;
	}

	for (const profile of await FindAllNonNullKeys("discordId", guild.id)) {
		if (memberIds.has(profile.discordId) || GetActiveBan(profile)) continue;

		const preference = profile.privacyOption || PRIVACY_PREFERENCE.DELETE_OPTIONAL;
		if (preference === PRIVACY_PREFERENCE.KEEP_ALL) continue;
		// delete everything only has to run once, after that only the moderation history can be left
		if (preference === PRIVACY_PREFERENCE.DELETE_ALL && !(profile.email || profile.verifycode || profile.birthday !== null)) continue;

		// the rest is checked in the features, which keep their data in memory, so this is cheap
		await ApplyLeavePreference(guild.client, guild.id, profile.discordId, profile).catch((error) =>
			console.error("Could not apply the leave preference in the privacy cleanup:", SafeError(error)),
		);
	}
}
