import type { ChatInputCommandInteraction, Collection, GuildMember, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from "discord.js";
import { IsTeacherEmail } from "../../../../features/emails.js";
import { GetFullServerConfig } from "../../../../utils/configManager.js";
import { COLORS, Fail } from "../../../../utils/embeds.js";
import { HasPermission } from "../../../../utils/permissions.js";
import { FindAllNonNullKeys } from "../../../../utils/profileManager.js";

// how many members each list shows, the count says how many there are in total
const MAX_LISTED = 10;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand.setName("status").setDescription("How many are verified, and who has a role or email that doesn't match");

/** "<@1>, <@2> and 3 more", or a dash when the list is empty */
function ListMembers(ids: string[]): string {
	if (ids.length === 0) return "-# None";
	const shown = ids.slice(0, MAX_LISTED).map((id) => `<@${id}>`).join(", ");
	return ids.length > MAX_LISTED ? `${shown} and ${ids.length - MAX_LISTED} more` : shown;
}

const Percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "0%");

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	// the lists come from the saved emails
	if (!(await HasPermission(interaction, PermissionFlagsBits.Administrator))) return;

	const guild = interaction.guild;
	const config = await GetFullServerConfig(guild.id);
	const verifiedRole = config?.verifiedRoleId ? guild.roles.cache.get(config.verifiedRoleId) : undefined;
	if (!verifiedRole) {
		await interaction.editReply(Fail("The verified role isn't set up, pick it with `/config set verified_role`."));
		return;
	}

	// the roles are read from the cache, so everyone has to be in it
	let members: Collection<string, GuildMember> = guild.members.cache;
	if (members.size < guild.memberCount) {
		const fetched = await guild.members.fetch().catch(() => null);
		if (!fetched) {
			await interaction.editReply(Fail("Couldn't load the member list from Discord, try again in a minute."));
			return;
		}
		members = fetched;
	}
	const humans = members.filter((member) => !member.user.bot);

	const withEmail = await FindAllNonNullKeys("email", guild.id);
	const withCode = await FindAllNonNullKeys("verifycode", guild.id);
	const emailOf = new Map(withEmail.map((profile) => [profile.discordId, profile.email as string]));

	const verified = humans.filter((member) => member.roles.cache.has(verifiedRole.id));
	// left and came back, or the role was taken away. Pressing verify again gives it back without the form
	const emailNoRole = [...emailOf.keys()].filter((id) => humans.has(id) && !verified.has(id));
	// given by hand, or from before the bot saved emails
	const roleNoEmail = [...verified.keys()].filter((id) => !emailOf.has(id));
	// got a code but the form never came back
	const started = withCode.map((profile) => profile.discordId).filter((id) => humans.has(id) && !emailOf.has(id) && !verified.has(id));
	const teacherRoleId = config?.teacherRoleId;
	const teacherNoRole = teacherRoleId ? [...emailOf].filter(([id, email]) => IsTeacherEmail(email) && humans.get(id) && !humans.get(id)?.roles.cache.has(teacherRoleId)).map(([id]) => id) : [];

	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle("✅ Verification status")
		.setDescription(
			`**${verified.size}** of **${humans.size}** members are verified (${Percent(verified.size, humans.size)}).\n` +
				`**${emailOf.size}** emails are saved in this server.`,
		)
		.addFields(
			{ name: `⏳ Got a code, no form yet (${started.length})`, value: ListMembers(started) },
			{ name: `📧 Email but no verified role (${emailNoRole.length})`, value: `${ListMembers(emailNoRole)}\n-# Pressing verify again gives it back, no form needed.` },
			{ name: `🏷️ Verified role but no email (${roleNoEmail.length})`, value: `${ListMembers(roleNoEmail)}\n-# Given by hand, or from before emails were saved. \`/admin verify manual\` adds one.` },
		)
		.setFooter({ text: "Bots aren't counted" });

	if (teacherRoleId) {
		embed.addFields({ name: `👨‍🏫 Teacher email but no teacher role (${teacherNoRole.length})`, value: ListMembers(teacherNoRole) });
	}

	await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}
