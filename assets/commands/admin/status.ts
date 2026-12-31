import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, PermissionFlagsBits } from "discord.js";
import { eq, sql } from "drizzle-orm";
import { db } from "../../../db/client.js";
import { userProfileTable } from "../../../db/schema.js";
import { GetSessions, IsActive } from "../../../features/lfg.js";
import { SETTINGS } from "../../../features/serverSettings.js";
import { IsTicketChannel, IsTicketClosed } from "../../../features/tickets/ticket.js";
import { GetFullServerConfig } from "../../../utils/configManager.js";
import { COLORS } from "../../../utils/embeds.js";
import { DiscordTime } from "../../../utils/format.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";
import { GetTasks } from "../../../utils/taskStatus.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand.setName("status").setDescription("Shows how the bot is doing");

async function GetProfileCounts(guildId: string): Promise<{ total: number; emails: number } | null> {
	try {
		const [row] = await db
			.select({ total: sql<number>`count(*)`, emails: sql<number>`count(${userProfileTable.email})` })
			.from(userProfileTable)
			.where(eq(userProfileTable.serverId, guildId));
		return row;
	} catch {
		return null;
	}
}

async function GetDatabasePing(): Promise<string> {
	const start = performance.now();
	try {
		await db.execute(sql`select 1`);
		return `${Math.round(performance.now() - start)} ms`;
	} catch {
		return "not reachable";
	}
}

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.Administrator))) return;

	const guild = interaction.guild;
	const client = interaction.client;

	const [config, profiles, databasePing, lfgSessions] = await Promise.all([
		GetFullServerConfig(guild.id, true),
		GetProfileCounts(guild.id),
		GetDatabasePing(),
		GetSessions(guild.id),
	]);

	const missing = SETTINGS.filter((setting) => (config?.[setting.key] ?? setting.fallback ?? null) === null);
	const openTickets = guild.channels.cache.filter((channel) => IsTicketChannel(channel, config?.ticketCategory) && !IsTicketClosed(channel)).size;

	const tasks = GetTasks().map(([name, { lastRun, lastError, lastErrorAt }]) => {
		if (lastErrorAt && lastErrorAt > (lastRun ?? 0)) return `⚠️ ${name}: failed ${DiscordTime(lastErrorAt, "R")}, ${lastError}`;
		return lastRun ? `✅ ${name}: ${DiscordTime(lastRun, "R")}` : `⏳ ${name}: not run yet`;
	});

	const embed = new EmbedBuilder()
		.setTitle("Bot status")
		.setColor(missing.length > 0 || databasePing === "not reachable" ? COLORS.warning : COLORS.success)
		.addFields(
			{ name: "Online since", value: DiscordTime(Date.now() - process.uptime() * 1000, "R"), inline: true },
			{ name: "Discord", value: `${Math.round(client.ws.ping)} ms`, inline: true },
			{ name: "Database", value: databasePing, inline: true },
			{ name: "Memory", value: `${Math.round(process.memoryUsage().rss / 1048576)} MB`, inline: true },
			{ name: "Runtime", value: `Bun ${process.versions.bun}`, inline: true },
			{ name: "Servers", value: `${client.guilds.cache.size}`, inline: true },
			{
				name: "This server",
				value: [
					`Members: ${guild.memberCount}`,
					profiles ? `Profiles: ${profiles.total} (${profiles.emails} with an email)` : "Profiles: could not be counted",
					`Open tickets: ${openTickets}`,
					`Game sessions: ${lfgSessions.filter(IsActive).length}`,
				].join("\n"),
			},
			{
				name: `Settings (${SETTINGS.length - missing.length}/${SETTINGS.length})`,
				value: missing.length > 0 ? `Not set: ${missing.map((setting) => setting.label).join(", ")}` : "Everything is set",
			},
			{ name: "Background tasks", value: tasks.join("\n").slice(0, 1000) },
		);

	await interaction.editReply({ embeds: [embed] });
}
