import type { SlashCommandSubcommandBuilder } from "discord.js";
import { CancelGiveaway } from "../../../features/giveaway.js";
import { Ok } from "../../../utils/embeds.js";
import { LogAction, SendRoutineLog } from "../../../utils/logChannel.js";
import { GiveawayOption, StartGiveawayCommand } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("cancel")
		.setDescription("Cancel a giveaway and delete its message")
		.addStringOption(GiveawayOption("The giveaway to cancel"));

export default async function command(interaction: GuildCommandInteraction) {
	const giveaway = await StartGiveawayCommand(interaction, "cancel", "running");
	if (!giveaway) return;

	await CancelGiveaway(interaction.client, giveaway);
	await interaction.editReply(Ok("Giveaway cancelled."));
	await LogAction(interaction, `cancelled the giveaway for **${giveaway.prize}**.`, SendRoutineLog);
}
