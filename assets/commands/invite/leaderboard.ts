import type { SlashCommandSubcommandBuilder } from "discord.js";
import { InviteLeaderboardPage } from "../../../features/inviteLeaderboard.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("leaderboard")
		.setDescription("Who has invited the most people");

export default async function command(interaction: GuildCommandInteraction) {
	await interaction.deferReply();
	await interaction.editReply(await InviteLeaderboardPage(interaction.guildId, interaction.user.id));
}
