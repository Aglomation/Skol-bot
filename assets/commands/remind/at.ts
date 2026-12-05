import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { AddReminder, MAX_REMINDER_DELAY_MS } from "../../../features/reminders.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { DiscordTime } from "../../../utils/format.js";
import { ParseSwedenTime } from "../../../utils/swedenTime.js";

// a date without a time is in the morning
const DEFAULT_TIME = { hour: 8, minute: 0 };
const HOW_TO = "Write it like `14:30`, `imorgon 8:00`, `fredag 15:00`, `24/12 18:00` or `2026-12-24 18:00` (Swedish time).";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("at")
		.setDescription("Set a reminder for a date and time")
		.addStringOption((option) => option.setName("when").setDescription("Like 14:30, imorgon 8:00, fredag 15:00 or 24/12 18:00 (Swedish time)").setMaxLength(40).setRequired(true))
		.addStringOption((option) => option.setName("about").setDescription("What to remind you about").setMaxLength(300).setRequired(true));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const now = Date.now();
	const dueAt = ParseSwedenTime(interaction.options.getString("when", true), DEFAULT_TIME, now);
	if (dueAt === null) {
		await interaction.editReply(Fail(`I couldn't read that time. ${HOW_TO}`));
		return;
	}
	if (dueAt <= now) {
		await interaction.editReply(Fail(`${DiscordTime(dueAt)} has already passed, pick a time later than now.`));
		return;
	}
	if (dueAt - now > MAX_REMINDER_DELAY_MS) {
		await interaction.editReply(Fail("That's more than a year away, pick an earlier time."));
		return;
	}

	const reminder = await AddReminder({
		userId: interaction.user.id,
		guildId: interaction.guild.id,
		channelId: interaction.channelId,
		text: interaction.options.getString("about", true),
		dueAt,
	});
	if (typeof reminder === "string") {
		await interaction.editReply(Fail(reminder));
		return;
	}

	await interaction.editReply(
		Ok(`I'll remind you ${DiscordTime(dueAt, "F")} (${DiscordTime(dueAt, "R")}).\n-# In your DMs, or here if they're closed.`, "⏰ Reminder set"),
	);
}
