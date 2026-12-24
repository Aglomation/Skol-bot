import type { SlashCommandSubcommandBuilder } from "discord.js";
import { BuildEntriesReply } from "../../../features/giveaway.js";
import type { GiveawayInteraction } from "./shared.js";
import { GiveawayOption, StartGiveawayCommand } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("entries")
		.setDescription("See who entered a giveaway")
		.addStringOption(GiveawayOption("The giveaway to look at"));

export default async function command(interaction: GiveawayInteraction) {
	const giveaway = await StartGiveawayCommand(interaction, "see the entries of", "any");
	if (giveaway) await interaction.editReply(BuildEntriesReply(giveaway));
}
