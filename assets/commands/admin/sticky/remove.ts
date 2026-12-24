import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { GetGuildStickies, RemoveSticky } from "../../../../features/sticky.js";
import { TextChannelOption } from "../../../../utils/channels.js";
import { Fail, Ok } from "../../../../utils/embeds.js";
import { LogAction } from "../../../../utils/logChannel.js";
import { StartStaffCommand } from "../../../../utils/subcommands.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("remove")
		.setDescription("Remove the sticky message of a channel")
		.addChannelOption(TextChannelOption);

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.Administrator))) return;

	const channelId = interaction.options.getChannel("channel")?.id ?? interaction.channelId;
	if (!(await RemoveSticky(interaction.client, channelId))) {
		const others = (await GetGuildStickies(interaction.guild.id)).map(([id]) => `<#${id}>`);
		await interaction.editReply(Fail(`<#${channelId}> has no sticky message.${others.length > 0 ? `\n-# These do: ${others.join(", ")}` : ""}`));
		return;
	}

	await interaction.editReply(Ok(`Removed the sticky message in <#${channelId}>.`));
	await LogAction(interaction, `removed the sticky message in <#${channelId}>.`);
}
