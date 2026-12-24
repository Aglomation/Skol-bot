import type { SlashCommandSubcommandBuilder } from "discord.js";
import { MAX_WINNERS, RerollGiveaway } from "../../../features/giveaway.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { CouldNot } from "../../../utils/errorText.js";
import type { GiveawayInteraction } from "./shared.js";
import { GiveawayOption, StartGiveawayCommand } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("reroll")
		.setDescription("Draw new winners for an ended giveaway, old winners are skipped")
		.addStringOption(GiveawayOption("The ended giveaway"))
		.addIntegerOption((option) =>
			option.setName("winners").setDescription("How many new winners (default 1)").setMinValue(1).setMaxValue(MAX_WINNERS),
		);

export default async function command(interaction: GiveawayInteraction) {
	const giveaway = await StartGiveawayCommand(interaction, "reroll", "ended");
	if (!giveaway) return;

	const count = interaction.isChatInputCommand() ? (interaction.options.getInteger("winners") ?? 1) : 1;
	try {
		const winners = await RerollGiveaway(interaction.client, giveaway, count);
		if (winners.length === 0) await interaction.editReply(Warn("Nobody else can win, there are no valid entries left."));
		else await interaction.editReply(Ok(`New ${winners.length === 1 ? "winner" : "winners"} drawn and announced.`));
	} catch (error) {
		await interaction.editReply(Fail(CouldNot("reroll the giveaway", error)));
	}
}
