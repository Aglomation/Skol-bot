import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags } from "discord.js";
import { MAX_PER_USER } from "../../../features/personalList.js";
import { REMINDER_COLOR, Reminders } from "../../../features/reminders.js";
import { Info } from "../../../utils/embeds.js";
import { Cut, DiscordTime } from "../../../utils/format.js";

// MAX_PER_USER lines have to fit in one embed
const MAX_LINE_TEXT = 120;

export const builder = (subcommand: SlashCommandSubcommandBuilder) => subcommand.setName("list").setDescription("See your reminders");

export default async function command(interaction: GuildCommandInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const reminders = await Reminders.Of(interaction.guild.id, interaction.user.id);
	if (reminders.length === 0) {
		await interaction.editReply(Info("You have no reminders. Set one with `/remind me`."));
		return;
	}

	const lines = reminders.map(({ dueAt, text }) => `${DiscordTime(dueAt, "R")} · ${Cut(text, MAX_LINE_TEXT)}`);
	const embed = new EmbedBuilder()
		.setColor(REMINDER_COLOR)
		.setTitle("Your reminders")
		.setDescription(lines.join("\n"))
		.setFooter({ text: `${reminders.length}/${MAX_PER_USER} • /remind delete removes one` });

	await interaction.editReply({ embeds: [embed] });
}
