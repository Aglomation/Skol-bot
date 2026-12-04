import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    EmbedBuilder,
    MessageFlags,
    PermissionFlagsBits,
} from "discord.js";
import { TICKET_BUTTON_ID } from "../../../../features/tickets.js";
import { GetServerConfig } from "../../../../utils/configManager.js";
import { COLORS, Warn } from "../../../../utils/embeds.js";
import { HasPermission } from "../../../../utils/permissions.js";
import { GetPostChannel } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("ticket")
        .setDescription("Posts the ticket button into the current channel");

export default async function command(
    interaction: ChatInputCommandInteraction,
) {
    if (!interaction.guild) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    if (!(await HasPermission(interaction, PermissionFlagsBits.BanMembers))) return;

    const channel = await GetPostChannel(interaction);
    if (!channel) return;

    // a button that makes tickets in a category that isn't set would only give errors
    const categoryId = await GetServerConfig(interaction.guild.id, "ticketCategory");
    if (!categoryId) {
        await interaction.editReply(Warn("Set the ticket category first: `/config set ticket_category`."));
        return;
    }

    const embed = new EmbedBuilder()
        .setTitle("🎫 Need help?")
        .setColor(COLORS.info)
        .setDescription(
            "Open a private channel with the staff.\n\n" +
            "- Questions\n" +
            "- Verification problems\n" +
            "- Reports",
        )
        .setFooter({ text: "A copy is saved for the staff when a ticket closes • /privacy policy" });

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId(`${TICKET_BUTTON_ID}:create`)
            .setLabel("Create ticket")
            .setEmoji("🎫")
            .setStyle(ButtonStyle.Primary),
    );

    await channel.send({ embeds: [embed], components: [row] });

    // the staff get in with their role, without them only the admins can see the tickets
    const modRoleId = await GetServerConfig(interaction.guild.id, "modRoleId");
    const adminRoleId = await GetServerConfig(interaction.guild.id, "adminRoleId");
    const logChannelId = await GetServerConfig(interaction.guild.id, "logChannel");

    const warnings = [
        ...(!modRoleId && !adminRoleId ? ["No mod or admin role set, only admins can see tickets."] : []),
        ...(!logChannelId ? ["No log channel set, closed tickets won't be saved."] : []),
    ];

    if (warnings.length > 0) {
        await interaction.editReply(Warn(`Ticket button posted, but:\n${warnings.map((warning) => `- ${warning}`).join("\n")}`));
        return;
    }

    await interaction.deleteReply();
}
