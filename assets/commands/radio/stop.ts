import type { ChatInputCommandInteraction, GuildMember, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { CanControl, GetSession, StopRadio } from "../../../features/radio/player.js";
import { Fail, Ok } from "../../../utils/embeds.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) => subcommand.setName("stop").setDescription("Stop the radio and make it leave");

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const session = GetSession(interaction.guild.id);
	if (!session) {
		await interaction.editReply(Fail("The radio isn't playing."));
		return;
	}
	if (!(await CanControl(session, interaction.member as GuildMember))) {
		await interaction.editReply(Fail(`Join <#${session.channelId}> to control the radio.`));
		return;
	}

	await StopRadio(interaction.guild.id);
	await interaction.editReply(Ok("⏹️ The radio stopped."));
}
