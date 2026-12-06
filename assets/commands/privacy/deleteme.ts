import type {
    ButtonInteraction,
    ChatInputCommandInteraction,
    Guild,
    SlashCommandSubcommandBuilder,
} from "discord.js";

import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ComponentType,
    MessageFlags,
} from "discord.js";
import { DeleteMemberData as DeleteAllData } from "../../../features/privacy.js";
import { RemoveVerifiedRoles } from "../../../features/verify/flow.js";
import { Fail, Info, Ok, Warn } from "../../../utils/embeds.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("deleteme")
        .setDescription("Request deletion of your data. This action is irreversible");

const CONFIRM_ID = "privacy_deleteme_confirm";
const CANCEL_ID = "privacy_deleteme_cancel";
const CONFIRMATION_TIMEOUT_MS = 30000;

/**
 * Asks "are you sure" with a confirm and a cancel button
 * @returns The press of the confirm button (still to be answered), null if they cancelled or didn't answer in time
 */
async function AskForConfirmation(interaction: ChatInputCommandInteraction): Promise<ButtonInteraction | null> {
    const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(CONFIRM_ID).setLabel("Delete my data").setEmoji("🗑️").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId(CANCEL_ID).setLabel("Cancel").setEmoji("✖️").setStyle(ButtonStyle.Secondary),
    );

    await interaction.reply({
        ...Warn("Delete your data? This can't be undone and removes your access to the server."),
        flags: MessageFlags.Ephemeral,
        components: [buttons],
    });
    const question = await interaction.fetchReply();

    let pressed: ButtonInteraction;
    try {
        pressed = await question.awaitMessageComponent({
            componentType: ComponentType.Button,
            time: CONFIRMATION_TIMEOUT_MS,
            filter: (press) => press.user.id === interaction.user.id,
        });
    } catch {
        await interaction.editReply({ ...Info("Timed out, nothing was deleted."), components: [] });
        return null;
    }

    if (pressed.customId !== CONFIRM_ID) {
        await pressed.update({ ...Info("Cancelled, nothing was deleted."), components: [] });
        return null;
    }

    return pressed;
}

/** Takes away the verified role, deletes what the bot has saved about the member, and tells them what is left */
async function DeleteMemberData(interaction: ChatInputCommandInteraction, guild: Guild) {
    const userId = interaction.user.id;

    try {
        // the access is removed first, if that fails nothing has been deleted yet
        const member = await guild.members.fetch(userId).catch(() => null);
        if (member && !(await RemoveVerifiedRoles(member))) {
            await interaction.editReply({ ...Fail("I couldn't remove your verified role, so nothing was deleted. Open a ticket and the staff will help."), components: [] });
            return;
        }

        // moderation history is kept as the privacy policy allows, a full delete needs an admin
        const keptHistory = await DeleteAllData(interaction.client, guild.id, userId);

        await interaction.editReply({
            ...Ok(
                "Your data is deleted and your access to the server is removed." +
                    (keptHistory ? "\n-# Your moderation history is kept, as the privacy policy says." : "") +
                    "\n-# Tickets and the staff's log channels aren't cleared automatically, open a ticket if you want that.",
                "🗑️ Data deleted",
            ),
            components: [],
        });
    } catch (error) {
        console.error("Error occurred while handling deletion request:", error);
        await interaction.editReply({
            ...Fail("Couldn't delete your data, try again in a moment or open a ticket."),
            components: [],
        });
    }
}

export default async function command(interaction: ChatInputCommandInteraction) {
    if (!interaction.guild || !interaction.member) {
        await interaction.reply({ ...Fail("This only works in a server."), flags: MessageFlags.Ephemeral });
        return;
    }

    const confirmation = await AskForConfirmation(interaction);
    if (!confirmation) return;

    // answering the button itself, otherwise discord shows "This interaction failed"
    await confirmation.update({ ...Info("⏳ Deleting your data..."), components: [] });

    await DeleteMemberData(interaction, interaction.guild);
}
