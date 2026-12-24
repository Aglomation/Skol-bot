import type { SlashCommandSubcommandBuilder } from "discord.js";
import { FinishGiveaway } from "../../../features/giveaway.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { CouldNot } from "../../../utils/errorText.js";
import { Plural } from "../../../utils/format.js";
import type { GiveawayInteraction } from "./shared.js";
import { GiveawayOption, StartGiveawayCommand } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("end")
		.setDescription("End a giveaway now and draw the winners")
		.addStringOption(GiveawayOption("The giveaway to end"));

export default async function command(interaction: GiveawayInteraction) {
	const giveaway = await StartGiveawayCommand(interaction, "end", "running");
	if (!giveaway) return;

	try {
		const winners = await FinishGiveaway(interaction.client, giveaway);
		if (winners === null) await interaction.editReply(Warn("That giveaway is already ending."));
		else if (winners.length === 0) await interaction.editReply(Warn("Giveaway ended with no valid entries."));
		else await interaction.editReply(Ok(`Giveaway ended, ${Plural(winners.length, "winner")} drawn.`));
	} catch (error) {
		await interaction.editReply(Fail(CouldNot("end the giveaway", error)));
	}
}
