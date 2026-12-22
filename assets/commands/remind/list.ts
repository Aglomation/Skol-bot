import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags } from "discord.js";
import { GetReminders, MAX_REMINDERS_PER_USER, REMINDER_COLOR } from "../../../features/reminders.js";
import { Info } from "../../../utils/embeds.js";
import { DiscordTime, Cut } from "../../../utils/format.js";

// one line each, a long text is cut so 25 reminders fit in one embed
const MAX_LINE_TEXT = 120;

export const builder = (subcommand: SlashCommandSubcommandBuilder) => subcommand.setName("list").setDescription("See your reminders");

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const reminders = await GetReminders(interaction.guild.id, interaction.user.id);
	if (reminders.length === 0) {
		await interaction.editReply(Info("You have no reminders. Set one with `/remind me`."));
		return;
	}

	const lines = reminders.map((reminder) => {
		const text = Cut(reminder.text, MAX_LINE_TEXT);
		return `${DiscordTime(reminder.dueAt, "R")} · ${text}`;
	});

	const embed = new EmbedBuilder()
		.setColor(REMINDER_COLOR)
		.setTitle("Your reminders")
		.setDescription(lines.join("\n"))
		.setFooter({ text: `${reminders.length}/${MAX_REMINDERS_PER_USER} • /remind delete removes one` });

	await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}
