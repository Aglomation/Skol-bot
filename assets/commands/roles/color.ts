import type { SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { BuildColorMessages, GetColorRoles } from "../../../features/colorRoles.js";
import { CheckVerified } from "../../../utils/permissions.js";
import { RespondWithMany } from "../../../utils/respond.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand.setName("color").setDescription("Change your color");

export default async function command(interaction: GuildCommandInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	if (!(await CheckVerified(interaction))) return;

	await RespondWithMany(interaction, await BuildColorMessages(interaction.client, GetColorRoles(interaction.guild).options));
}
