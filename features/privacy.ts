import type { Client, Guild } from "discord.js";
import { PRIVACY_PREFERENCE } from "../db/schema.js";
import { SafeError } from "../utils/errorText.js";
import { GetActiveBan } from "../utils/moderationManager.js";
import { DeletePersonalData, FindAllNonNullKeys, UpdateProfile } from "../utils/profileManager.js";
import { RemoveUserDeadlines } from "./deadlines.js";
import { RemoveUserFromGiveaways } from "./giveaway.js";
import { RemoveUserInvites } from "./invites.js";
import { RemoveUserFromLfg } from "./lfg.js";
import { RemoveUserPolls } from "./poll.js";
import { DeleteListener } from "./radio/listeners.js";
import { RemoveUserReminders } from "./reminders.js";
import { RemoveUserStarboard } from "./starboard.js";

export const PRIVACY_LABELS: Record<number, string> = {
	[PRIVACY_PREFERENCE.KEEP_ALL]: "Keep everything",
	[PRIVACY_PREFERENCE.DELETE_OPTIONAL]: "Delete everything but my email (default)",
	[PRIVACY_PREFERENCE.DELETE_ALL]: "Delete everything, verify again to come back",
};

/**
 * Everything but the moderation history, which the privacy policy allows keeping
 * Throws if the database fails, so nobody is told their data is gone when it isn't
 * @returns true if the moderation history was kept
 */
export async function DeleteMemberData(client: Client, guildId: string, userId: string): Promise<boolean> {
	const keptHistory = await DeletePersonalData(userId, guildId);
	await DeleteFeatureData(client, guildId, userId);
	return keptHistory;
}

export async function DeleteFeatureData(client: Client, guildId: string, userId: string): Promise<void> {
	await RemoveUserFromLfg(client, guildId, userId);
	await RemoveUserFromGiveaways(guildId, userId);
	await RemoveUserReminders(guildId, userId);
	await RemoveUserDeadlines(guildId, userId);
	await RemoveUserStarboard(client, guildId, userId);
	await RemoveUserPolls(guildId, userId);
	await RemoveUserInvites(guildId, userId);
	await DeleteListener(guildId, userId);
}

// while a ban is active DeletePersonalData keeps the email, the daily cleanup deletes it once the ban is over
export async function ApplyLeavePreference(client: Client, guildId: string, userId: string, profile: UserProfile | null): Promise<void> {
	switch (profile?.privacyOption || PRIVACY_PREFERENCE.DELETE_OPTIONAL) {
		case PRIVACY_PREFERENCE.DELETE_ALL:
			await DeleteMemberData(client, guildId, userId);
			break;
		case PRIVACY_PREFERENCE.DELETE_OPTIONAL:
			// the email and verify code stay, so they don't have to verify again if they come back
			if (profile && profile.birthday !== null) await UpdateProfile(userId, guildId, { birthday: null });
			await DeleteFeatureData(client, guildId, userId);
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
		const alreadyDeletedAll = preference === PRIVACY_PREFERENCE.DELETE_ALL && !(profile.email || profile.verifycode || profile.birthday !== null);
		if (alreadyDeletedAll) continue;

		await ApplyLeavePreference(guild.client, guild.id, profile.discordId, profile).catch((error) =>
			console.error("Could not apply the leave preference in the privacy cleanup:", SafeError(error)),
		);
	}
}
