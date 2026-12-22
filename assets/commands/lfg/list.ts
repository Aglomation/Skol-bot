import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags } from "discord.js";
import { GetUpcoming } from "../../../features/lfg.js";
import { COLORS, Info } from "../../../utils/embeds.js";
import { MessageLink, DiscordTime } from "../../../utils/format.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand.setName("list").setDescription("Shows the list of sessions");

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;

	const sessions = (await GetUpcoming(interaction.guild.id)).slice(0, 15);
	if (sessions.length === 0) {
		await interaction.reply({ ...Info("No sessions right now.\n-# Start one with `/lfg create`."), flags: MessageFlags.Ephemeral });
		return;
	}

	const lines = sessions.map((session) => {
		const url = MessageLink(session.guildId, session.channelId, session.id);
		const slots = session.maxPlayers === null ? `${session.going.length}` : `${session.going.length}/${session.maxPlayers}`;
		return `${DiscordTime(session.startsAt, "R")} **[${session.game}](${url})** · <@${session.hostId}> · ${slots} going`;
	});

	const embed = new EmbedBuilder().setTitle("Sessions").setColor(COLORS.success).setDescription(lines.join("\n"));
	await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
}
