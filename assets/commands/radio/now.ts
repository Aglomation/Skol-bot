import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { BuildEmbed, GetSession } from "../../../features/radio/player.js";
import { Info } from "../../../utils/embeds.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) => subcommand.setName("now").setDescription("See what the radio is playing right now");

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;

	const session = GetSession(interaction.guild.id);
	if (!session) {
		await interaction.reply({ ...Info("Nothing is playing right now. Start something with `/radio play` or `/radio dokumentär`.", "📻 Radio"), flags: MessageFlags.Ephemeral });
		return;
	}

	// the same card as the panel in the voice chat, without the buttons
	const embed = BuildEmbed(session).addFields({ name: "📍 Where", value: `<#${session.channelId}> · started by <@${session.startedBy}>` });
	await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
}
