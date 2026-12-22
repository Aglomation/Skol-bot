import type { Guild, GuildMember, User } from "discord.js";
import { FormatDuration } from "../utils/duration.js";
import { COLORS } from "../utils/embeds.js";
import { DiscordTime } from "../utils/format.js";
import { SendLog } from "../utils/logChannel.js";
import { ModDm, SendDirectMessage } from "../utils/modDm.js";
import type { ModAction } from "../utils/moderationManager.js";
import { AddModAction, GetActiveMute, NoteBotTimeoutChange } from "../utils/moderationManager.js";
import { GetProfileStrict } from "../utils/profileManager.js";

// Too many warns in a short time gives an automatic mute, so the staff don't have to keep count
// Voided warns don't count, and someone who is already muted isn't muted again

const DAY_MS = 24 * 60 * 60 * 1000;
const WARN_LIMIT = 3;
const WARN_WINDOW_DAYS = 7;
const AUTO_MUTE_MS = DAY_MS;

export const WARN_RULE = `${WARN_LIMIT} in ${WARN_WINDOW_DAYS} days gives a mute of ${FormatDuration(AUTO_MUTE_MS)}`;

/** The warns from the last days that aren't voided */
export function CountRecentWarns(actions: ModAction[], now = Date.now()): number {
	return actions.filter((action) => action.type === "warn" && !action.voided && now - action.at <= WARN_WINDOW_DAYS * DAY_MS).length;
}

type Warning = {
	guild: Guild;
	user: User;
	/** null if they aren't in the server, then there is no automatic mute */
	member: GuildMember | null;
	reason: string;
	/** Who gave it, the bot itself for the automod */
	by: string | null;
};

/**
 * Warns someone: the DM, the case in their history, and the automatic mute if it was one too many
 * @returns caseNumber null if it couldn't be saved, autoMute a line about the mute if there is something to say
 */
export async function GiveWarning({ guild, user, member, reason, by }: Warning): Promise<{ caseNumber: number | null; autoMute: string | null }> {
	const dmSent = await SendDirectMessage(
		user,
		ModDm(
			COLORS.warning,
			`⚠️ Warned in ${guild.name}`,
			[{ name: "Reason", value: reason }],
			"Please follow the rules to avoid further action. Questions? Reply here and the staff will see it.",
		),
	);
	const caseNumber = await AddModAction(user.id, guild.id, { type: "warn", by, reason, ...(dmSent ? {} : { dm: false }) });
	// only when this one was saved, otherwise it isn't counted
	const autoMute = caseNumber !== null && member ? await ApplyWarnLimit(member) : null;

	return { caseNumber, autoMute };
}

/**
 * Times someone out without a moderator: the DM, the case and the mod log. A longer mute they already have is kept
 * @param reason Shown to them and the staff
 * @returns the case number (null if it couldn't be saved), false if they couldn't be muted
 */
export async function AutoMute(member: GuildMember, durationMs: number, reason: string): Promise<number | null | false> {
	if (!member.moderatable) return false;

	const until = Math.max(Date.now() + durationMs, member.communicationDisabledUntilTimestamp ?? 0);
	try {
		NoteBotTimeoutChange(member.guild.id, member.id);
		await member.timeout(until - Date.now(), reason);
	} catch (error) {
		console.error("Could not give the automatic mute:", error);
		return false;
	}

	const dmSent = await SendDirectMessage(
		member.user,
		ModDm(COLORS.error, `🔇 Muted in ${member.guild.name}`, [
			{ name: "Reason", value: reason },
			{ name: "Ends", value: `${DiscordTime(until, "F")} (${DiscordTime(until, "R")})` },
		]),
	);

	// by null: the bot did it, not a moderator
	const caseNumber = await AddModAction(member.id, member.guild.id, { type: "mute", by: null, reason, until, ...(dmSent ? {} : { dm: false }) });
	await SendLog(member.client, member.guild.id, `<@${member.id}> was muted automatically until ${DiscordTime(until, "f")}. ${reason} (case #${caseNumber ?? "?"}).`);

	return caseNumber;
}

/**
 * Mutes the member if they reached the warn limit, call it after the warn is saved
 * @returns A line for the moderator about what happened, null if they are under the limit
 */
async function ApplyWarnLimit(member: GuildMember): Promise<string | null> {
	const profile = await GetProfileStrict(member.id, member.guild.id).catch(() => null);
	if (!profile) return null;

	const warns = CountRecentWarns(profile.moderation);
	if (warns < WARN_LIMIT || GetActiveMute(profile)) return null;

	const why = `${warns} warns in ${WARN_WINDOW_DAYS} days`;
	const caseNumber = await AutoMute(member, AUTO_MUTE_MS, `Automatic: ${why}`);
	if (caseNumber === false) return `⚠️ They have ${why}, but I couldn't mute them (they're an admin, their role is above mine, or Discord said no). Use \`/mod mute\` if needed.`;

	return `🔇 That's ${why}, so they were muted for **${FormatDuration(AUTO_MUTE_MS)}** automatically (case #${caseNumber ?? "?"}).`;
}
