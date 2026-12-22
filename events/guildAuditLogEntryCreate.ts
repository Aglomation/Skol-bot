import type { Guild, GuildAuditLogsEntry } from "discord.js";
import { Events } from "discord.js";
import { LogAuditEntry } from "../features/serverLog.js";

export default {
	name: Events.GuildAuditLogEntryCreate,
	once: false,
	async execute(entry: GuildAuditLogsEntry, guild: Guild) {
		await LogAuditEntry(entry, guild);
	},
};
