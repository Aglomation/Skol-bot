import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { InviteLeaderboard } from "../../../features/invites.js";
import { Info } from "../../../utils/embeds.js";
import { Plural } from "../../../utils/format.js";

const TOP = 10;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("leaderboard")
		.setDescription("Who has invited the most people");

export default async function command(interaction: ChatInputCommandInteraction) {
	await interaction.deferReply();

	const board = await InviteLeaderboard(interaction.guildId as string);
	const Line = (place: number) => `**${place + 1}.** <@${board[place].userId}> · ${Plural(board[place].count, "invite")}`;
	const lines = board.slice(0, TOP).map((_, place) => Line(place));

	const own = board.findIndex((entry) => entry.userId === interaction.user.id);
	if (own >= TOP) lines.push(`\n${Line(own)}`);

	const text = lines.length > 0 ? `${lines.join("\n")}\n-# Counts people who are still here.` : "No invites counted yet.";
	await interaction.editReply(Info(text, "Invite leaderboard"));
}
