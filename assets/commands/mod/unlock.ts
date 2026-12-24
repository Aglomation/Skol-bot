import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { UnlockChannel, UnlockedNotice } from "../../../features/channelLock.js";
import { PickedTextChannel, TextChannelOption } from "../../../utils/channels.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { LogAction } from "../../../utils/logChannel.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("unlock")
		.setDescription("Unlock a locked channel")
		.addChannelOption(TextChannelOption);

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.ManageChannels))) return;

	const channel = PickedTextChannel(interaction);
	if (!channel) {
		await interaction.editReply(Fail("Only text and announcement channels can be unlocked."));
		return;
	}

	const problem = await UnlockChannel(channel, interaction.user);
	if (problem) {
		await interaction.editReply(Fail(problem));
		return;
	}

	await channel.send({ embeds: [UnlockedNotice()] }).catch(() => null);

	await interaction.editReply(Ok(`<#${channel.id}> is unlocked.`));
	await LogAction(interaction, `unlocked <#${channel.id}>.`);
}
