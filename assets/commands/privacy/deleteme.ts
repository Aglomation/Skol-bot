import type { ChatInputCommandInteraction, Guild, SlashCommandSubcommandBuilder } from "discord.js";

import { MessageFlags } from "discord.js";
import { DeleteMemberData as DeleteAllData } from "../../../features/privacy.js";
import { RemoveVerifiedRoles } from "../../../features/verify/flow.js";
import { AskToConfirm } from "../../../utils/confirm.js";
import { Fail, Info, Ok } from "../../../utils/embeds.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("deleteme")
        .setDescription("Request deletion of your data. This action is irreversible");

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
                "Data deleted",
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

    const confirmation = await AskToConfirm(interaction, {
        question: "Delete all your data?\n-# This can't be undone and removes your access to the server.",
        confirmLabel: "Delete my data",
        confirmEmoji: "🗑️",
        nothingDone: "Nothing was deleted.",
    });
    if (!confirmation) return;

    // answering the button itself, otherwise discord shows "This interaction failed"
    await confirmation.update({ ...Info("Deleting your data..."), components: [] });

    await DeleteMemberData(interaction, interaction.guild);
}
