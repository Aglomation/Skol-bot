import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { RemoveDeadline } from "../../../features/deadlines.js";
import { Fail, Ok } from "../../../utils/embeds.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("done")
		.setDescription("Remove a deadline from your list")
		.addStringOption((option) => option.setName("deadline").setDescription("The deadline").setAutocomplete(true).setRequired(true));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const removed = await RemoveDeadline(interaction.guild.id, interaction.user.id, interaction.options.getString("deadline", true));
	if (!removed) {
		await interaction.editReply(Fail("You have no deadline like that, pick one from the list."));
		return;
	}

	await interaction.editReply({ ...Ok(`**${removed.text}** is off your list.`, "✅ Done"), allowedMentions: { parse: [] } });
}
