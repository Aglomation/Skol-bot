import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { ChannelType, MessageFlags } from "discord.js";
import { GetGuildStickies, RemoveSticky } from "../../../../features/sticky.js";
import { Fail, Ok } from "../../../../utils/embeds.js";
import { SendLog } from "../../../../utils/logChannel.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("remove")
		.setDescription("Remove the sticky message of a channel")
		.addChannelOption((option) =>
			option.setName("channel").setDescription("The channel, default is this one").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const channelId = interaction.options.getChannel("channel")?.id ?? interaction.channelId;
	if (!(await RemoveSticky(interaction.client, channelId))) {
		const others = (await GetGuildStickies(interaction.guild.id)).map(([id]) => `<#${id}>`);
		await interaction.editReply(Fail(`<#${channelId}> has no sticky message.${others.length > 0 ? `\n-# These do: ${others.join(", ")}` : ""}`));
		return;
	}

	await interaction.editReply(Ok(`📌 The sticky message in <#${channelId}> is removed.`));
	await SendLog(interaction.client, interaction.guild.id, `<@${interaction.user.id}> removed the sticky message in <#${channelId}>.`);
}
