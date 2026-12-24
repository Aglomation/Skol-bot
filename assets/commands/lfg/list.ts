import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder } from "discord.js";
import { GetUpcoming, SlotsText } from "../../../features/lfg.js";
import { COLORS, Info } from "../../../utils/embeds.js";
import { DiscordTime, MessageLink } from "../../../utils/format.js";
import { Respond } from "../../../utils/respond.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand.setName("list").setDescription("Shows the list of sessions");

export default async function command(interaction: GuildCommandInteraction) {
	const sessions = (await GetUpcoming(interaction.guild.id)).slice(0, 15);
	if (sessions.length === 0) {
		await Respond(interaction, Info("No sessions right now.\n-# Start one with `/lfg create`."));
		return;
	}

	const lines = sessions.map((session) => {
		const url = MessageLink(session.guildId, session.channelId, session.id);
		return `${DiscordTime(session.startsAt, "R")} **[${session.game}](${url})** · <@${session.hostId}> · ${SlotsText(session)} going`;
	});

	const embed = new EmbedBuilder().setTitle("Sessions").setColor(COLORS.success).setDescription(lines.join("\n"));
	await Respond(interaction, { embeds: [embed] });
}
