import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { BuildRulesEmbeds, MENTIONED_CHANNELS_MESSAGE } from "../../../../features/rules.js";
import { GetUsableChannel } from "../../../../utils/channels.js";
import { StartStaffCommand } from "../../../../utils/subcommands.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("rules")
        .setDescription("Posts the server rules embed into the current channel");

export default async function command(interaction: GuildCommandInteraction) {
    if (!(await StartStaffCommand(interaction, PermissionFlagsBits.BanMembers))) return;

    const channel = await GetUsableChannel(interaction);
    if (!channel) return;

    await channel.send({ embeds: BuildRulesEmbeds(interaction.guild) });
    await channel.send(MENTIONED_CHANNELS_MESSAGE);

    await interaction.deleteReply();
}
