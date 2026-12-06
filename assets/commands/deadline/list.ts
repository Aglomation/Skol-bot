import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags } from "discord.js";
import { DEADLINE_COLOR, FormatDeadline, GetDeadlines, MAX_DEADLINES_PER_USER } from "../../../features/deadlines.js";
import { Info } from "../../../utils/embeds.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) => subcommand.setName("list").setDescription("See your deadlines, the next one first");

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const deadlines = await GetDeadlines(interaction.guild.id, interaction.user.id);
	if (deadlines.length === 0) {
		await interaction.editReply(Info("You have no deadlines. Add one with `/deadline add`."));
		return;
	}

	const now = Date.now();
	const embed = new EmbedBuilder()
		.setColor(DEADLINE_COLOR)
		.setTitle("📚 Your deadlines")
		.setDescription(deadlines.map((deadline) => FormatDeadline(deadline, now)).join("\n"))
		.setFooter({ text: `${deadlines.length}/${MAX_DEADLINES_PER_USER} • /deadline done removes one` });

	await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}
