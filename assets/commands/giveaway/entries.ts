import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { BuildEntriesReply, CanManageGiveaway, FindGiveaway } from "../../../features/giveaway.js";
import { Fail } from "../../../utils/embeds.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("entries")
		.setDescription("See who entered a giveaway")
		.addStringOption((option) =>
			option.setName("giveaway").setDescription("The giveaway to look at").setAutocomplete(true).setRequired(true),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const giveaway = await FindGiveaway(interaction.guild.id, interaction.options.getString("giveaway", true));
	if (!giveaway) {
		await interaction.editReply(Fail("Giveaway not found, pick one from the list.\n-# Ended giveaways are kept for 7 days."));
		return;
	}
	if (!(await CanManageGiveaway(interaction, giveaway, "see the entries of"))) return;

	await interaction.editReply(BuildEntriesReply(giveaway));
}
