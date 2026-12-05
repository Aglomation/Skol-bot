import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { RemoveVerifiedRoles } from "../../../../features/verify/flow.js";
import { Fail, Ok, Warn } from "../../../../utils/embeds.js";
import { SendLog } from "../../../../utils/logChannel.js";
import { HasPermission } from "../../../../utils/permissions.js";
import { GetProfileStrict, PROFILE_FAILED, UpdateProfile } from "../../../../utils/profileManager.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("clear")
        .setDescription("Removes the email of a user and the verified and teacher roles, they have to verify again")
        .addUserOption((option) =>
            option
                .setName("user")
                .setDescription("User to clear the email for")
                .setRequired(true),
        );

export default async function command(
    interaction: ChatInputCommandInteraction,
) {
    if (!interaction.guild) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // Ban Members assumes you're a moderator or admin
    if (!(await HasPermission(interaction, PermissionFlagsBits.BanMembers))) return;

    const user = interaction.options.getUser("user", true);

    // only touch the profile if there is something to clear, UpdateProfile would make an empty one
    // a database that fails must not look like a user without an email, then it would say it cleared something it didn't
    let profile: UserProfile | null;
    try {
        profile = await GetProfileStrict(user.id, interaction.guild.id);
    } catch (error) {
        console.error("Could not read the profile in /admin verify clear:", error);
        await interaction.editReply(Fail("Couldn't read their profile, check the console."));
        return;
    }
    if (profile?.email) {
        const saved = await UpdateProfile(user.id, interaction.guild.id, { email: null });
        if (saved === PROFILE_FAILED) {
            await interaction.editReply(Fail("Couldn't clear the email, check the console."));
            return;
        }
    }

    // removes the verified role, and the teacher role since that came from the email
    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    if (!member) {
        await interaction.editReply(Ok(`Email cleared for **${user.tag}**. Not in the server, so no roles removed.`));
        await SendLog(interaction.client, interaction.guild.id, `<@${interaction.user.id}> cleared the email of <@${user.id}>, they aren't in the server.`);
        return;
    }

    if (!(await RemoveVerifiedRoles(member))) {
        await interaction.editReply(Warn(`Email cleared for **${user.tag}**, but I couldn't remove their roles. Move my role above the verified role, or remove them by hand.`));
        await SendLog(interaction.client, interaction.guild.id, `<@${interaction.user.id}> cleared the email of <@${user.id}>, but the roles couldn't be removed.`);
        return;
    }

    await interaction.editReply(Ok(`Email, verified and teacher roles cleared for **${user.tag}**.`));

    await SendLog(interaction.client, interaction.guild.id, `<@${interaction.user.id}> cleared the email and verify roles of <@${user.id}>.`);
}
