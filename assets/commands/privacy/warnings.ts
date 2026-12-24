import type { SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { ShowOwnHistory } from "../../../features/modHistory.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand.setName("warnings").setDescription("See your own warnings, mutes and bans");

export default async function command(interaction: GuildCommandInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	await ShowOwnHistory(interaction, interaction.guild.id);
}
