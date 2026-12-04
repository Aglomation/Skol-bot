import type {
	ButtonInteraction,
    ChatInputCommandInteraction,
    SlashCommandSubcommandBuilder,
} from "discord.js";

import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ComponentType,
    MessageFlags,
} from "discord.js";
import { GetServerConfig } from "../../../utils/configManager.js";
import { RemoveUserFromLfg } from "../../../utils/lfg.js";
import { DeletePersonalData } from "../../../utils/profileManager.js";
import { COLORS, Fail, Info, Notice, Ok } from "../../../utils/embeds.js";

const CONFIRM_ID = "privacy_deleteme_confirm";
const CANCEL_ID = "privacy_deleteme_cancel";
const CONFIRM_TIMEOUT_MS = 30000;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("deleteme")
        .setDescription("Request deletion of your data. This action is irreversible");

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
    if (!interaction.guild || !interaction.member) {
        await interaction.reply({
            ...Fail("This only works in a server."),
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId(CONFIRM_ID)
            .setLabel("Delete")
            .setEmoji("🗑️")
            .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
            .setCustomId(CANCEL_ID)
            .setLabel("Cancel")
            .setEmoji("✖️")
            .setStyle(ButtonStyle.Secondary),
    );

    await interaction.reply({
        content: "",
        embeds: [
            Notice("warning", "This can't be undone and removes your access to the server.", "Delete your data?").setColor(COLORS.error),
        ],
        flags: MessageFlags.Ephemeral,
        components: [row],
    });

    const message = await interaction.fetchReply();

    let buttonInteraction: ButtonInteraction;
    try {
        buttonInteraction = await message.awaitMessageComponent({
            componentType: ComponentType.Button,
            time: CONFIRM_TIMEOUT_MS,
            filter: (i) => i.user.id === interaction.user.id,
        });
    } catch {
        await interaction.editReply({
            ...Info("Timed out, nothing was deleted."),
            components: [],
        });
        return;
    }

    if (buttonInteraction.customId !== CONFIRM_ID) {
        await buttonInteraction.update({
            ...Info("Canceled, nothing was deleted."),
            components: [],
        });
        return;
    }

    // answering the button itself, otherwise discord shows "This interaction failed"
    await buttonInteraction.update({
        ...Info("Deleting your data..."),
        components: [],
    });

    try {
        // the access is removed first, if that fails nothing has been deleted yet
        const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
        // the teacher role came from the email.
        const roleIds = [
            await GetServerConfig(interaction.guild.id, "verifiedRoleId"),
            await GetServerConfig(interaction.guild.id, "teacherRoleId"),
        ].filter((id): id is string => !!id && !!member?.roles.cache.has(id));
        if (member && roleIds.length > 0) {
            await member.roles.remove(roleIds);
        }

        // moderation history is kept as the privacy policy allows, a full delete needs an admin
        const keptHistory = await DeletePersonalData(interaction.user.id, interaction.guild.id);
        await RemoveUserFromLfg(interaction.client, interaction.guild.id, interaction.user.id);
        await interaction.editReply({
            ...Ok(
                "Your data is deleted and your access removed." +
                    (keptHistory ? "\n-# Moderation history is kept (see the privacy policy)." : "") +
                    "\n-# Tickets and staff logs aren't cleared, ask an admin for that.",
                "Data deleted",
            ),
            components: [],
        });
    } catch (error) {
        console.error("Error occurred while handling deletion request:", error);
        await interaction.editReply({
            ...Fail("Something went wrong, try again or contact an admin."),
            components: [],
        });
    }
}
