import type { GuildMember, PartialGuildMember } from "discord.js";
import { AuditLogEvent, Events } from "discord.js";
import { LogMemberChanges } from "../features/serverLog.js";
import { SendLog } from "../utils/logChannel.js";
import { AddModAction, GetActiveMute, IsBotTimeoutChange } from "../utils/moderationManager.js";
import { GetProfile } from "../utils/profileManager.js";
import { DiscordTime } from "../utils/format.js";

// the audit log entry shows up a moment after the member update
const AUDIT_LOG_DELAY_MS = 2000;
// only entries this new can belong to the timeout that just changed
const AUDIT_LOG_MAX_AGE_MS = 15 * 1000;

/**
 * Looks in the audit log for who changed the timeout, and why
 * @returns null if not found (the bot can't read the audit log, or it is too old)
 */
async function FindTimeoutChange(member: GuildMember): Promise<{ executorId: string | null; reason: string | null } | null> {
	try {
		const logs = await member.guild.fetchAuditLogs({ type: AuditLogEvent.MemberUpdate, limit: 10 });
		const entry = logs.entries.find(
			(log) =>
				log.targetId === member.id &&
				Date.now() - log.createdTimestamp < AUDIT_LOG_MAX_AGE_MS &&
				log.changes.some((change) => change.key === "communication_disabled_until"),
		);
		return entry ? { executorId: entry.executorId, reason: entry.reason } : null;
	} catch {
		return null;
	}
}

/**
 * Timeouts given or removed straight in Discord (not with /mod) are saved in the moderation history too
 * The bot's own timeouts are skipped, its commands save those themselves
 */
export default {
	name: Events.GuildMemberUpdate,
	once: false,
	async execute(oldMember: GuildMember | PartialGuildMember, newMember: GuildMember) {
		await LogMemberChanges(oldMember, newMember);

		const now = Date.now();
		const wasMuted = (oldMember.communicationDisabledUntilTimestamp ?? 0) > now;
		const until = newMember.communicationDisabledUntilTimestamp ?? 0;
		const isMuted = until > now;
		// nothing changed, or a mute was only renewed (the bot renews mutes over 28 days)
		if (wasMuted === isMuted) return;
		if (IsBotTimeoutChange(newMember.guild.id, newMember.id)) return;

		await new Promise((resolve) => setTimeout(resolve, AUDIT_LOG_DELAY_MS));

		const change = await FindTimeoutChange(newMember);
		const executorId = change?.executorId ?? null;
		if (executorId && executorId === newMember.client.user.id) return;

		const guildId = newMember.guild.id;
		const profile = await GetProfile(newMember.id, guildId);

		if (!isMuted) {
			// no active mute in the history means nothing to end
			if (!GetActiveMute(profile)) return;
			await AddModAction(newMember.id, guildId, { type: "unmute", by: executorId, reason: "Timeout removed in Discord" });
			await SendLog(
				newMember.client,
				guildId,
				`The timeout of <@${newMember.id}> was removed in Discord${executorId ? ` by <@${executorId}>` : ""}, the mute is ended in the history too.`,
			);
			return;
		}

		// without the audit log it could be the bot's own mute, that one is already saved
		if (!executorId || GetActiveMute(profile)) return;
		const reason = change?.reason || "Timed out in Discord";
		await AddModAction(newMember.id, guildId, { type: "mute", by: executorId, reason, until });
		await SendLog(
			newMember.client,
			guildId,
			`<@${executorId}> timed out <@${newMember.id}> in Discord until ${DiscordTime(until)}: ${reason}. Saved in the moderation history.`,
		);
	},
};
