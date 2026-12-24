import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, PermissionFlagsBits } from "discord.js";
import { IsTeacherEmail } from "../../../../features/emails.js";
import { Succeeded } from "../../../../utils/async.js";
import { GetFullServerConfig } from "../../../../utils/configManager.js";
import { COLORS, Fail } from "../../../../utils/embeds.js";
import { Mentions } from "../../../../utils/format.js";
import { LoadAllMembers } from "../../../../utils/memberUtils.js";
import { FindAllNonNullKeys } from "../../../../utils/profileManager.js";
import { StartStaffCommand } from "../../../../utils/subcommands.js";

const MAX_LISTED = 10;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand.setName("status").setDescription("How many are verified, and who has a role or email that doesn't match");

function ListMembers(ids: string[]): string {
	if (ids.length === 0) return "-# None";
	const shown = Mentions(ids.slice(0, MAX_LISTED));
	return ids.length > MAX_LISTED ? `${shown} and ${ids.length - MAX_LISTED} more` : shown;
}

const Percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "0%");

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.Administrator))) return;

	const guild = interaction.guild;
	const config = await GetFullServerConfig(guild.id);
	const verifiedRole = config?.verifiedRoleId ? guild.roles.cache.get(config.verifiedRoleId) : undefined;
	if (!verifiedRole) {
		await interaction.editReply(Fail("The verified role isn't set up, pick it with `/config set verified_role`."));
		return;
	}

	if (!(await Succeeded(LoadAllMembers(guild)))) {
		await interaction.editReply(Fail("Couldn't load the member list from Discord, try again in a minute."));
		return;
	}
	const humans = guild.members.cache.filter((member) => !member.user.bot);

	const withEmail = await FindAllNonNullKeys("email", guild.id);
	const withCode = await FindAllNonNullKeys("verifycode", guild.id);
	const emailOf = new Map(withEmail.map((profile) => [profile.discordId, profile.email as string]));

	const verified = humans.filter((member) => member.roles.cache.has(verifiedRole.id));
	const emailNoRole = [...emailOf.keys()].filter((id) => humans.has(id) && !verified.has(id));
	const roleNoEmail = [...verified.keys()].filter((id) => !emailOf.has(id));
	const started = withCode.map((profile) => profile.discordId).filter((id) => humans.has(id) && !emailOf.has(id) && !verified.has(id));
	const teacherRoleId = config?.teacherRoleId;
	const teacherNoRole = humans.filter((member) => teacherRoleId && IsTeacherEmail(emailOf.get(member.id) ?? "") && !member.roles.cache.has(teacherRoleId)).map(({ id }) => id);

	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle("Verification status")
		.setDescription(
			`**${verified.size}** of **${humans.size}** members are verified (${Percent(verified.size, humans.size)}).\n` +
				`**${emailOf.size}** emails are saved in this server.`,
		)
		.addFields(
			{ name: `Got a code, no form yet (${started.length})`, value: ListMembers(started) },
			{ name: `Email but no verified role (${emailNoRole.length})`, value: `${ListMembers(emailNoRole)}\n-# Pressing verify again gives it back, no form needed.` },
			{ name: `Verified role but no email (${roleNoEmail.length})`, value: `${ListMembers(roleNoEmail)}\n-# Given by hand, or from before emails were saved. \`/admin verify manual\` adds one.` },
		)
		.setFooter({ text: "Bots aren't counted" });

	if (teacherRoleId) {
		embed.addFields({ name: `Teacher email but no teacher role (${teacherNoRole.length})`, value: ListMembers(teacherNoRole) });
	}

	await interaction.editReply({ embeds: [embed] });
}
