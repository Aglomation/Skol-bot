import type { SlashCommandSubcommandBuilder, User } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { IsEmail } from "../../../../features/emails.js";
import { CompleteVerification, RemoveVerifiedRoles } from "../../../../features/verify/roles.js";
import { Fail, Ok, Warn } from "../../../../utils/embeds.js";
import { LogAction } from "../../../../utils/logChannel.js";
import { UserOption } from "../../../../utils/options.js";
import { FindByValue, PROFILE_DUPLICATE, UpdateProfile } from "../../../../utils/profileManager.js";
import { StartStaffCommand } from "../../../../utils/subcommands.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("manual")
        .setDescription("Manually verifies a user by setting their email and giving them the verify role")
        .addUserOption(UserOption("User to manually verify"))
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

function FindEmailProblem(email: string): Problem | null {
    if (email.includes("+")) return "Emails with a + are aliases of another address, use it without the +.";
    // any email works, alumni don't have a school one
    return IsEmail(email) ? null : "That isn't an email address.";
}

async function FreeUpEmail(interaction: GuildCommandInteraction, user: User, email: string, force: boolean): Promise<boolean> {
    const guildId = interaction.guild.id;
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

    const cleared = await UpdateProfile(existingProfile.discordId, existingProfile.serverId, { email: null });
    if (cleared !== null) {
        await interaction.editReply(Fail("Couldn't clear the email from the other account, nothing changed."));
        return false;
    }

    const oldMember = await interaction.guild.members.fetch(existingProfile.discordId).catch(() => null);
    const rolesRemoved = oldMember ? await RemoveVerifiedRoles(oldMember) : true;
    await LogAction(
        interaction,
        `removed the email of <@${existingProfile.discordId}> to verify <@${user.id}> with it.` +
            (rolesRemoved ? "" : " Their verified roles couldn't be removed, do it by hand."),
    );
    return true;
}

export default async function command(interaction: GuildCommandInteraction) {
    if (!(await StartStaffCommand(interaction, PermissionFlagsBits.Administrator))) return;

    const guild = interaction.guild;
    const user = interaction.options.getUser("user", true);
    const email = interaction.options.getString("email", true).trim().toLowerCase();
    const force = interaction.options.getBoolean("force") ?? false;

    const problem = FindEmailProblem(email);
    if (problem) {
        await interaction.editReply(Fail(problem));
        return;
    }

    if (!(await FreeUpEmail(interaction, user, email, force))) return;

    const saved = await UpdateProfile(user.id, guild.id, { email });
    if (saved === PROFILE_DUPLICATE) {
        await interaction.editReply(Fail("That email is still used by another account, nothing changed."));
        return;
    }
    if (saved !== null) {
        await interaction.editReply(Fail("Couldn't save the email, check the console."));
        return;
    }

    const member = await guild.members.fetch(user.id).catch(() => null);
    const completed = member ? await CompleteVerification(member, email) : false;

    let reply = Warn("Email saved, but they aren't in the server so no roles were given.");
    if (member && completed) {
        reply = Ok(`**${user.tag}** is verified.`);
    } else if (member) {
        reply = Warn("Email saved, but I couldn't give the roles. Move my role above the verified role and run this again.");
    }

    await interaction.editReply(reply);

    await LogAction(interaction, completed ? `verified <@${user.id}> by hand.` : `saved an email for <@${user.id}>, but no roles were given.`);
}
