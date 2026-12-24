import type { SlashCommandSubcommandBuilder } from "discord.js";
import {
    ButtonBuilder,
    ButtonStyle,
    EmbedBuilder,
    PermissionFlagsBits,
} from "discord.js";
import { TICKET_BUTTON_ID } from "../../../../features/tickets/ticket.js";
import { GetUsableChannel } from "../../../../utils/channels.js";
import { Row } from "../../../../utils/components.js";
import { COLORS } from "../../../../utils/embeds.js";
import { StartStaffCommand } from "../../../../utils/subcommands.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("ticket")
        .setDescription("Posts the ticket button into the current channel");

export default async function command(interaction: GuildCommandInteraction) {
    if (!(await StartStaffCommand(interaction, PermissionFlagsBits.BanMembers))) return;

    const channel = await GetUsableChannel(interaction);
    if (!channel) return;

    const embed = new EmbedBuilder()
        .setTitle("Need help?")
        .setColor(COLORS.info)
        .setDescription(
            "Open a private channel with the staff.\n\n" +
            "- Questions\n" +
            "- Verification problems\n" +
            "- Reports",
        )
        .setFooter({ text: "A copy is saved for the staff when a ticket closes • /privacy policy" });

    const button = new ButtonBuilder()
        .setCustomId(`${TICKET_BUTTON_ID}:create`)
        .setLabel("Create ticket")
        .setEmoji("🎫")
        .setStyle(ButtonStyle.Primary);

    await channel.send({ embeds: [embed], components: [Row(button)] });
    await interaction.deleteReply();
}
