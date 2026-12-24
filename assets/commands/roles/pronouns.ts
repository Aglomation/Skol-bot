import type { SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { BuildStep } from "../../../features/verify/questions.js";
import { CheckVerified } from "../../../utils/permissions.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("pronouns")
		.setDescription("Change your pronouns");

export default async function command(interaction: GuildCommandInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	if (await CheckVerified(interaction)) await interaction.editReply(BuildStep("pronouns", [], "roles"));
}
