import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { ChannelType, MessageFlags, PermissionFlagsBits } from "discord.js";
import type { LockableChannel } from "../../../features/channelLock.js";
import { UnlockChannel, UnlockedNotice } from "../../../features/channelLock.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { SendLog } from "../../../utils/logChannel.js";
import { HasPermission } from "../../../utils/permissions.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("unlock")
		.setDescription("Lets everyone write in a locked channel again")
		.addChannelOption((option) =>
			option.setName("channel").setDescription("The channel, default is this one").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	if (!(await HasPermission(interaction, PermissionFlagsBits.ManageChannels))) return;

	const picked = interaction.options.getChannel("channel");
	const channel = interaction.guild.channels.cache.get(picked?.id ?? interaction.channelId);
	if (channel?.type !== ChannelType.GuildText && channel?.type !== ChannelType.GuildAnnouncement) {
		await interaction.editReply(Fail("Only text and announcement channels can be unlocked."));
		return;
	}

	const problem = await UnlockChannel(channel as LockableChannel, interaction.user);
	if (problem) {
		await interaction.editReply(Fail(problem));
		return;
	}

	await channel.send({ embeds: [UnlockedNotice()] }).catch(() => null);

	await interaction.editReply(Ok(`🔓 <#${channel.id}> is unlocked.`));
	await SendLog(interaction.client, interaction.guild.id, `<@${interaction.user.id}> unlocked <#${channel.id}>.`);
}
