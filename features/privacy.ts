import type { Client, Guild } from "discord.js";
import { PRIVACY_PREFERENCE } from "../db/schema.js";
import { SafeError } from "../utils/errorText.js";
import { GetActiveBan } from "../utils/moderationManager.js";
import { DeletePersonalData, FindAllNonNullKeys, UpdateProfile } from "../utils/profileManager.js";
import { Deadlines } from "./deadlines.js";
import { GiveawayUserIds, RemoveUserFromGiveaways } from "./giveaway.js";
import { InviteUserIds, RemoveUserInvites } from "./invites.js";
import { RemoveUserFromLfg } from "./lfg.js";
import { RemoveUserPolls } from "./poll.js";
import { DeleteListener } from "./radio/listeners.js";
import { Reminders } from "./reminders.js";
import { RemoveUserStarboard } from "./starboard.js";

export const PRIVACY_LABELS: Record<number, string> = {
	[PRIVACY_PREFERENCE.KEEP_ALL]: "Keep everything",
	[PRIVACY_PREFERENCE.DELETE_OPTIONAL]: "Delete everything but my email (default)",
	[PRIVACY_PREFERENCE.DELETE_ALL]: "Delete everything, verify again to come back",
};

export const LeavePreference = (profile: UserProfile | null): number => profile?.privacyOption || PRIVACY_PREFERENCE.DELETE_OPTIONAL;

// errors aren't caught here, so nobody is told their data is gone when it isn't
export async function DeleteMemberData(client: Client, guildId: string, userId: string): Promise<boolean> {
	const keptHistory = await DeletePersonalData(userId, guildId);
	await DeleteFeatureData(client, guildId, userId);
	return keptHistory;
}

async function DeleteFeatureData(client: Client, guildId: string, userId: string): Promise<void> {
	await RemoveUserFromLfg(client, guildId, userId);
	await RemoveUserFromGiveaways(guildId, userId);
	await Reminders.RemoveUser(guildId, userId);
	await Deadlines.RemoveUser(guildId, userId);
	await RemoveUserStarboard(client, guildId, userId);
	await RemoveUserPolls(client, guildId, userId);
	await RemoveUserInvites(guildId, userId);
	await DeleteListener(guildId, userId);
}

export async function ApplyLeavePreference(client: Client, guildId: string, userId: string, profile: UserProfile | null): Promise<void> {
	switch (LeavePreference(profile)) {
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

// a list much smaller than discord's count is missing people, and their data would be deleted
const MIN_FETCHED_SHARE = 0.95;

// catches the members that left while the bot was offline, and emails kept for a ban that has ended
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

	const profiles = await FindAllNonNullKeys("discordId", guild.id);
	const withProfile = new Set(profiles.map((profile) => profile.discordId));
	const cached = await Promise.all([InviteUserIds(guild.id), GiveawayUserIds(guild.id), Reminders.UserIds(guild.id), Deadlines.UserIds(guild.id)]);
	for (const userId of new Set(cached.flat())) {
		if (memberIds.has(userId) || withProfile.has(userId)) continue;
		await DeleteFeatureData(guild.client, guild.id, userId).catch((error) =>
			console.error("Could not delete the data of someone who left in the privacy cleanup:", SafeError(error)),
		);
	}

	for (const profile of profiles) {
		if (memberIds.has(profile.discordId) || GetActiveBan(profile)) continue;

		const preference = LeavePreference(profile);
		if (preference === PRIVACY_PREFERENCE.KEEP_ALL) continue;
		const alreadyDeletedAll = preference === PRIVACY_PREFERENCE.DELETE_ALL && !(profile.email || profile.verifycode || profile.birthday !== null);
		if (alreadyDeletedAll) continue;

		await ApplyLeavePreference(guild.client, guild.id, profile.discordId, profile).catch((error) =>
			console.error("Could not apply the leave preference in the privacy cleanup:", SafeError(error)),
		);
	}
}
