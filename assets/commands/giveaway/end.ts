import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { CanManageGiveaway, FindGiveaway, FinishGiveaway, IsActive } from "../../../features/giveaway.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { Plural } from "../../../utils/format.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("end")
		.setDescription("End a giveaway now and draw the winners")
		.addStringOption((option) =>
			option.setName("giveaway").setDescription("The giveaway to end").setAutocomplete(true).setRequired(true),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	
	const giveaway = await FindGiveaway(interaction.guild.id, interaction.options.getString("giveaway", true));
	if (!giveaway) {
		await interaction.editReply(Fail("Giveaway not found, pick one from the list."));
		return;
	}
	if (!IsActive(giveaway)) {
		await interaction.editReply(Warn("That giveaway has already ended.\n-# Use `/giveaway reroll` to draw a new winner."));
		return;
	}
	if (!(await CanManageGiveaway(interaction, giveaway, "end"))) return;
	try {
		const winners = await FinishGiveaway(interaction.client, giveaway);
		if (winners === null) {
			await interaction.editReply(Warn("That giveaway is already ending."));
			return;
		}

		await interaction.editReply(winners.length > 0 ? Ok(`Giveaway ended, ${Plural(winners.length, "winner")} drawn.`) : Warn("Giveaway ended with no valid entries."));
	} catch (error) {
		console.error("Could not end a giveaway:", error);
		await interaction.editReply(Fail(`Couldn't end the giveaway: ${ExplainError(error)}`));
	}
}
