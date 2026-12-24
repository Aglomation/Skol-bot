import type { SlashCommandSubcommandBuilder } from "discord.js";
import { InviteLeaderboard } from "../../../features/invites.js";
import { Info } from "../../../utils/embeds.js";
import { Plural } from "../../../utils/format.js";

const TOP = 10;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("leaderboard")
		.setDescription("Who has invited the most people");

export default async function command(interaction: GuildCommandInteraction) {
	await interaction.deferReply();

	const board = await InviteLeaderboard(interaction.guildId);
	const ranked = board.map(([userId, count], index) => `**${index + 1}.** <@${userId}> · ${Plural(count, "invite")}`);
	const own = board.findIndex(([userId]) => userId === interaction.user.id);

	const lines = ranked.slice(0, TOP);
	if (own >= TOP) lines.push(`\n${ranked[own]}`);
	await interaction.editReply(Info(lines.join("\n") || "No invites counted yet.", "Invite leaderboard"));
}
