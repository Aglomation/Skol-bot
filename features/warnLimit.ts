import type { GuildMember } from "discord.js";
import { EmbedBuilder } from "discord.js";
import { FormatDuration } from "../utils/duration.js";
import { COLORS } from "../utils/embeds.js";
import { DiscordTime } from "../utils/format.js";
import { SendLog } from "../utils/logChannel.js";
import type { ModAction } from "../utils/moderationManager.js";
import { AddModAction, GetActiveMute, NoteBotTimeoutChange } from "../utils/moderationManager.js";
import { GetProfileStrict } from "../utils/profileManager.js";

// Too many warns in a short time gives an automatic mute, so the staff don't have to keep count
// Voided warns don't count, and someone who is already muted isn't muted again

export const WARN_LIMIT = 3;
const WARN_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const AUTO_MUTE_MS = 24 * 60 * 60 * 1000;

/** The warns from the last 30 days that aren't voided */
export function CountRecentWarns(actions: ModAction[], now = Date.now()): number {
	return actions.filter((action) => action.type === "warn" && !action.voided && now - action.at <= WARN_WINDOW_MS).length;
}

/**
 * Mutes the member for a day if they reached the warn limit, call it after the warn is saved
 * @returns A line for the moderator about what happened, null if they are under the limit
 */
export async function ApplyWarnLimit(member: GuildMember): Promise<string | null> {
	const profile = await GetProfileStrict(member.id, member.guild.id).catch(() => null);
	if (!profile) return null;

	const warns = CountRecentWarns(profile.moderation);
	if (warns < WARN_LIMIT || GetActiveMute(profile)) return null;

	const why = `${warns} warns in 30 days`;
	if (!member.moderatable) return `⚠️ They have ${why}, but I can't time them out (they're an admin or their role is above mine).`;

	const until = Date.now() + AUTO_MUTE_MS;
	const reason = `Automatic: ${why}`;
	try {
		NoteBotTimeoutChange(member.guild.id, member.id);
		await member.timeout(AUTO_MUTE_MS, reason);
	} catch (error) {
		console.error("Could not give the automatic mute:", error);
		return `⚠️ They have ${why}, but the automatic mute failed. Mute them with \`/mod mute\` if needed.`;
	}

	const dm = new EmbedBuilder()
		.setColor(COLORS.error)
		.setTitle(`🔇 Muted in ${member.guild.name}`)
		.addFields(
			{ name: "Reason", value: `You got ${why}.` },
			{ name: "Ends", value: `${DiscordTime(until, "F")} (${DiscordTime(until, "R")})` },
		)
		.setFooter({ text: "Think it's a mistake? Reply here and the staff will see it." });
	const dmSent = await member.send({ embeds: [dm] }).then(
		() => true,
		() => false,
	);

	// by null: the bot did it, not a moderator
	const caseNumber = await AddModAction(member.id, member.guild.id, { type: "mute", by: null, reason, until, ...(dmSent ? {} : { dm: false }) });
	const length = FormatDuration(AUTO_MUTE_MS);
	await SendLog(member.client, member.guild.id, `🔇 <@${member.id}> was muted for ${length} automatically, ${why} (case #${caseNumber ?? "?"}).`);

	return `🔇 That's ${why}, so they were muted for **${length}** automatically (case #${caseNumber ?? "?"}).`;
}
