import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { RemoveVerifiedRoles } from "../../../../features/verify/roles.js";
import { Fail, Ok, Warn } from "../../../../utils/embeds.js";
import { LogAction } from "../../../../utils/logChannel.js";
import { UserOption } from "../../../../utils/options.js";
import { GetProfileStrict, PROFILE_FAILED, UpdateProfile } from "../../../../utils/profileManager.js";
import { StartStaffCommand } from "../../../../utils/subcommands.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("clear")
        .setDescription("Removes the email of a user and the verified and teacher roles, they have to verify again")
        .addUserOption(UserOption("User to clear the email for"));

export default async function command(interaction: GuildCommandInteraction) {
    if (!(await StartStaffCommand(interaction, PermissionFlagsBits.BanMembers))) return;

    const user = interaction.options.getUser("user", true);

    let profile: UserProfile | null;
    try {
        profile = await GetProfileStrict(user.id, interaction.guild.id);
    } catch (error) {
        console.error("Could not read the profile in /admin verify clear:", error);
        await interaction.editReply(Fail("Couldn't read their profile, check the console."));
        return;
    }
    // UpdateProfile would make an empty profile for someone who has none
    if (profile?.email) {
        const saved = await UpdateProfile(user.id, interaction.guild.id, { email: null });
        if (saved === PROFILE_FAILED) {
            await interaction.editReply(Fail("Couldn't clear the email, check the console."));
            return;
        }
    }

    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    if (!member) {
        await interaction.editReply(Ok(`Email cleared for **${user.tag}**. Not in the server, so no roles removed.`));
        await LogAction(interaction, `cleared the email of <@${user.id}>, they aren't in the server.`);
        return;
    }

    if (!(await RemoveVerifiedRoles(member))) {
        await interaction.editReply(Warn(`Email cleared for **${user.tag}**, but I couldn't remove their roles. Move my role above the verified role, or remove them by hand.`));
        await LogAction(interaction, `cleared the email of <@${user.id}>, but the roles couldn't be removed.`);
        return;
    }

    await interaction.editReply(Ok(`Email, verified and teacher roles cleared for **${user.tag}**.`));

    await LogAction(interaction, `cleared the email and verify roles of <@${user.id}>.`);
}
