import type { ChatInputCommandInteraction, GuildTextBasedChannel, SlashCommandSubcommandBuilder } from "discord.js";
import { ChannelType, MessageFlags, PermissionFlagsBits } from "discord.js";
import { EditSticky } from "../../../../features/stickyEditor.js";
import { Fail } from "../../../../utils/embeds.js";

// what the bot needs in the channel to post the sticky with its pictures and remove the old one
const NEEDED_PERMISSIONS = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.SendMessages,
	PermissionFlagsBits.ManageMessages,
	PermissionFlagsBits.EmbedLinks,
	PermissionFlagsBits.AttachFiles,
];

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("set")
		.setDescription("Set or edit the sticky message of a channel, with a preview to change the color and images")
		.addChannelOption((option) =>
			option.setName("channel").setDescription("The channel, default is this one").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;

	const picked = interaction.options.getChannel("channel");
	const channel = interaction.guild.channels.cache.get(picked?.id ?? interaction.channelId);
	if (channel?.type !== ChannelType.GuildText && channel?.type !== ChannelType.GuildAnnouncement) {
		await interaction.reply({ ...Fail("A sticky message only works in text and announcement channels."), flags: MessageFlags.Ephemeral });
		return;
	}
	const permissions = channel.permissionsFor(interaction.guild.members.me ?? interaction.client.user);
	if (!permissions?.has(NEEDED_PERMISSIONS)) {
		await interaction.reply({
			...Fail(`I need **Send Messages**, **Manage Messages**, **Embed Links** and **Attach Files** in <#${channel.id}>.`),
			flags: MessageFlags.Ephemeral,
		});
		return;
	}

	await EditSticky(interaction, channel as GuildTextBasedChannel, "text");
}
