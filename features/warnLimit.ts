import type { Guild, GuildMember, User } from "discord.js";
import { DAY_MS, FormatDuration } from "../utils/duration.js";
import { COLORS } from "../utils/embeds.js";
import { DiscordTime, TimeAndLeft } from "../utils/format.js";
import { SendLog } from "../utils/logChannel.js";
import { HistoryRow, ModDm, QUESTIONS_FOOTER, SendDirectMessage } from "../utils/modDm.js";
import type { ModAction } from "../utils/moderationManager.js";
import { AddModAction, GetActiveMute, NoteBotTimeoutChange } from "../utils/moderationManager.js";
import { GetProfileStrict } from "../utils/profileManager.js";

const WARN_LIMIT = 3;
export const WARN_WINDOW_DAYS = 7;
const AUTO_MUTE_MS = DAY_MS;

export const WARN_RULE = `${WARN_LIMIT} warnings in ${WARN_WINDOW_DAYS} days give a mute of ${FormatDuration(AUTO_MUTE_MS)}`;

export function CountRecentWarns(actions: ModAction[], now = Date.now()): number {
	return actions.filter((action) => action.type === "warn" && !action.voided && now - action.at <= WARN_WINDOW_DAYS * DAY_MS).length;
}

type Warning = {
	guild: Guild;
	user: User;
	member: GuildMember | null;
	reason: string;
	by: string | null;
};

export async function GiveWarning({ guild, user, member, reason, by }: Warning): Promise<{ caseNumber: number | null; autoMute: string | null }> {
	const dmSent = await SendDirectMessage(
		user,
		ModDm(
			COLORS.warning,
			`⚠️ Warned in ${guild.name}`,
			[{ name: "Reason", value: reason }],
			`${WARN_RULE}. ${QUESTIONS_FOOTER}`,
		),
		[HistoryRow(guild.id)],
	);
	const caseNumber = await AddModAction(user.id, guild.id, { type: "warn", by, reason, dm: dmSent });
	const autoMute = caseNumber !== null && member ? await ApplyWarnLimit(member) : null;

	return { caseNumber, autoMute };
}

// false if they couldn't be muted, null if they were but the case couldn't be saved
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
			{ name: "Ends", value: TimeAndLeft(until, "F") },
		]),
		[HistoryRow(member.guild.id)],
	);

	const caseNumber = await AddModAction(member.id, member.guild.id, { type: "mute", by: null, reason, until, dm: dmSent });
	await SendLog(member.client, member.guild.id, `<@${member.id}> was muted automatically until ${DiscordTime(until, "f")}. ${reason} (case #${caseNumber ?? "?"}).`);

	return caseNumber;
}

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
