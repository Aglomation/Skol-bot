import type { GuildMember, PartialGuildMember } from "discord.js";
import { AuditLogEvent, Events } from "discord.js";
import { LogMemberChanges } from "../features/serverLog.js";
import { Wait } from "../utils/async.js";
import { DiscordTime } from "../utils/format.js";
import { SendLog } from "../utils/logChannel.js";
import { AddModAction, GetActiveMute, IsBotTimeoutChange } from "../utils/moderationManager.js";
import { GetProfile } from "../utils/profileManager.js";

const AUDIT_LOG_DELAY_MS = 2000;
const AUDIT_LOG_MAX_AGE_MS = 15 * 1000;

async function FindTimeoutChange(member: GuildMember): Promise<{ executorId: string | null; reason: string | null } | null> {
	const logs = await member.guild.fetchAuditLogs({ type: AuditLogEvent.MemberUpdate, limit: 10 }).catch(() => null);
	const entry = logs?.entries.find(
		(log) =>
			log.targetId === member.id &&
			Date.now() - log.createdTimestamp < AUDIT_LOG_MAX_AGE_MS &&
			log.changes.some((change) => change.key === "communication_disabled_until"),
	);
	return entry ?? null;
}

async function SaveDiscordTimeout(before: GuildMember | PartialGuildMember, member: GuildMember): Promise<void> {
	const { client, guild } = member;
	const until = member.communicationDisabledUntilTimestamp ?? 0;
	const wasMuted = (before.communicationDisabledUntilTimestamp ?? 0) > Date.now();
	const isMuted = until > Date.now();
	if (wasMuted === isMuted || IsBotTimeoutChange(guild.id, member.id)) return;

	await Wait(AUDIT_LOG_DELAY_MS);
	const change = await FindTimeoutChange(member);
	const by = change?.executorId ?? null;
	if (by === client.user.id) return;

	const savedMute = GetActiveMute(await GetProfile(member.id, guild.id));

	// when nobody knows who did it, it could be the bot's own mute, that one is already saved
	if (isMuted && by && !savedMute) {
		const reason = change?.reason || "Timed out in Discord";
		await AddModAction(member.id, guild.id, { type: "mute", by, reason, until });
		await SendLog(client, guild.id, `<@${by}> timed out <@${member.id}> in Discord until ${DiscordTime(until)}: ${reason}. Saved in the moderation history.`);
	}
	if (!isMuted && savedMute) {
		await AddModAction(member.id, guild.id, { type: "unmute", by, reason: "Timeout removed in Discord" });
		await SendLog(client, guild.id, `The timeout of <@${member.id}> was removed in Discord${by ? ` by <@${by}>` : ""}, the mute is ended in the history too.`);
	}
}

export default {
	name: Events.GuildMemberUpdate,
	once: false,
	async execute(before: GuildMember | PartialGuildMember, member: GuildMember) {
		await LogMemberChanges(before, member);
		await SaveDiscordTimeout(before, member);
	},
};
