import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder, User } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { IsEmail } from "../../../../features/emails.js";
import { CompleteVerification, RemoveVerifiedRoles } from "../../../../features/verify/flow.js";
import { Fail, Ok, Warn } from "../../../../utils/embeds.js";
import { SendLog } from "../../../../utils/logChannel.js";
import { HasPermission } from "../../../../utils/permissions.js";
import { FindByValue, PROFILE_DUPLICATE, UpdateProfile } from "../../../../utils/profileManager.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("manual")
        .setDescription("Manually verifies a user by setting their email and giving them the verify role")
        .addUserOption((option) =>
            option
                .setName("user")
                .setDescription("User to manually verify")
                .setRequired(true),
        )
        .addStringOption((option) =>
            option
                .setName("email")
                .setDescription("Email to set for the user")
                .setRequired(true),
        )
        .addBooleanOption((option) =>
            option
                .setName("force")
                .setDescription("Force verification, clears email from existing user if it's already in use elsewhere")
                .setRequired(false),
        );

/**
 * Why an admin can't verify someone with this email, null if they can
 * Any email works (alumni don't have a school one), a teacher email gives the teacher role like the form does
 */
function FindEmailProblem(email: string): string | null {
    // a + makes an alias of another address, the same mailbox could get a second account
    if (email.includes("+")) {
        return "Emails with a + are aliases of another address, use it without the +.";
    }

    // alumni can have any email, but it has to be one
    if (!IsEmail(email)) return "That isn't an email address.";

    return null;
}

/**
 * Makes the email free for this user: it can be on another account in this server, which is cleared if the force option is on
 * @returns false if the email can't be used, the moderator has been told why
 */
async function FreeUpEmail(interaction: ChatInputCommandInteraction, guildId: string, user: User, email: string, force: boolean): Promise<boolean> {
    // the email is unique over all servers, so this finds it in other servers too (and if it is already theirs)
    const existingProfile = await FindByValue("email", email);
    const isSameUser = existingProfile?.discordId === user.id && existingProfile.serverId === guildId;
    if (!existingProfile || isSameUser) return true;

    if (existingProfile.serverId !== guildId) {
        await interaction.editReply(Fail("That email is used by an account on another server, contact Mumin."));
        return false;
    }

    if (!force) {
        await interaction.editReply(Warn("That email is used by another account. Use `force` to take it over."));
        return false;
    }

    // the profile has to be found by the discord id and server, the id of the profile row is something else
    const cleared = await UpdateProfile(existingProfile.discordId, existingProfile.serverId, { email: null });
    if (cleared !== null) {
        await interaction.editReply(Fail("Couldn't clear the email from the other account, nothing changed."));
        return false;
    }

    // the other account isn't verified anymore, so it doesn't keep the roles either
    const oldMember = await interaction.guild?.members.fetch(existingProfile.discordId).catch(() => null);
    const rolesRemoved = oldMember ? await RemoveVerifiedRoles(oldMember) : true;
    await SendLog(
        interaction.client,
        guildId,
        `<@${interaction.user.id}> removed the email of <@${existingProfile.discordId}> to verify <@${user.id}> with it.` +
            (rolesRemoved ? "" : " Their verified roles couldn't be removed, do it by hand."),
    );
    return true;
}

export default async function command(
    interaction: ChatInputCommandInteraction
) {
    if (!interaction.guild) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // Checks for admin
    if (!(await HasPermission(interaction, PermissionFlagsBits.Administrator))) return;

    const guild = interaction.guild;
    const user = interaction.options.getUser("user", true);
    // lowercase, emails are compared as typed so Name@lbs.se would be a different one from name@lbs.se
    const email = interaction.options.getString("email", true).trim().toLowerCase();
    const force = interaction.options.getBoolean("force") ?? false;

    const problem = FindEmailProblem(email);
    if (problem) {
        await interaction.editReply(Fail(problem));
        return;
    }

    if (!(await FreeUpEmail(interaction, guild.id, user, email, force))) return;

    const saved = await UpdateProfile(user.id, guild.id, { email });
    if (saved === PROFILE_DUPLICATE) {
        await interaction.editReply(Fail("That email is still used by another account, nothing changed."));
        return;
    }
    if (saved !== null) {
        await interaction.editReply(Fail("Couldn't save the email, check the console."));
        return;
    }

    // gives the roles, the verify answers are only kept in memory, if they are gone the member gets told to pick them again
    const member = await guild.members.fetch(user.id).catch(() => null);
    const completed = member ? await CompleteVerification(member, email) : false;

    let reply = Warn("Email saved, but they aren't in the server so no roles were given.");
    if (member && completed) {
        reply = Ok(`**${user.tag}** is verified.`);
    } else if (member) {
        reply = Warn("Email saved, but I couldn't give the roles. Move my role above the verified role and run this again.");
    }

    await interaction.editReply(reply);

    await SendLog(
        interaction.client,
        guild.id,
        completed
            ? `<@${user.id}> has been manually verified by <@${interaction.user.id}>.`
            : `<@${interaction.user.id}> saved an email for <@${user.id}>, but no roles were given.`,
    );
}
