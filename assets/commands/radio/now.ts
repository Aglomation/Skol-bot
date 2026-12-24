import type { SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { BuildEmbed } from "../../../features/radio/panel.js";
import { GetSession } from "../../../features/radio/player.js";
import { Info } from "../../../utils/embeds.js";
import { Respond } from "../../../utils/respond.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) => subcommand.setName("now").setDescription("See what the radio is playing right now");

export default async function command(interaction: GuildCommandInteraction) {
	const session = GetSession(interaction.guild.id);
	if (!session) {
		await Respond(interaction, Info("Nothing is playing right now. Start something with `/radio play` or `/radio dokumentär`.", "Radio"));
		return;
	}

	const embed = BuildEmbed(session).addFields({ name: "Where", value: `<#${session.channelId}> · started by <@${session.startedBy}>` });
	await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}
