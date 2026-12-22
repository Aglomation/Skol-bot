import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { AddReminder, MAX_REMINDER_DELAY_MS } from "../../../features/reminders.js";
import { FormatDuration, ParseDuration } from "../../../utils/duration.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { DiscordTime } from "../../../utils/format.js";

const MIN_DELAY_MS = 60 * 1000;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("me")
		.setDescription("Set a reminder")
		.addStringOption((option) => option.setName("in").setDescription("When, like 30m, 2h or 1d 12h").setMaxLength(30).setRequired(true))
		.addStringOption((option) => option.setName("about").setDescription("What to remind you about").setMaxLength(300).setRequired(true));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const delayMs = ParseDuration(interaction.options.getString("in", true));
	if (delayMs === null || !Number.isFinite(delayMs) || delayMs < MIN_DELAY_MS || delayMs > MAX_REMINDER_DELAY_MS) {
		await interaction.editReply(Fail("Pick a time between 1 minute and 1 year, like `30m`, `2h` or `1d 12h`."));
		return;
	}

	const reminder = await AddReminder({
		userId: interaction.user.id,
		guildId: interaction.guild.id,
		channelId: interaction.channelId,
		text: interaction.options.getString("about", true),
		dueAt: Date.now() + delayMs,
	});
	if (typeof reminder === "string") {
		await interaction.editReply(Fail(reminder));
		return;
	}

	await interaction.editReply(
		Ok(`I'll remind you in **${FormatDuration(delayMs)}** (${DiscordTime(reminder.dueAt)}).\n-# In your DMs, or here if they're closed.`, "Reminder set"),
	);
}
