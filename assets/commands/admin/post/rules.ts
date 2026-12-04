import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import {
    MessageFlags,
    PermissionFlagsBits,
} from "discord.js";
import { BuildRulesEmbed, MENTIONED_CHANNELS_MESSAGE } from "../../../../features/rules.js";
import { HasPermission } from "../../../../utils/permissions.js";
import { GetPostChannel } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("rules")
        .setDescription("Posts the server rules embed into the current channel");

export default async function command(
    interaction: ChatInputCommandInteraction,
) {
    if (!interaction.guild) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    if (!(await HasPermission(interaction, PermissionFlagsBits.BanMembers))) return;

    const channel = await GetPostChannel(interaction);
    if (!channel) return;

    await channel.send({ embeds: [BuildRulesEmbed(interaction.guild)] });
    await channel.send(MENTIONED_CHANNELS_MESSAGE);

    await interaction.deleteReply();
}
