import type { ChatInputCommandInteraction, GuildMember, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { SendLog } from "../../../utils/logChannel.js";
import { CheckHierarchy, HasPermission } from "../../../utils/permissions.js";

// the longest nickname discord allows
const MAX_NICKNAME_LENGTH = 32;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("nick")
		.setDescription("Changes or resets the nickname of a member")
		.addUserOption((option) => option.setName("user").setDescription("The member").setRequired(true))
		.addStringOption((option) =>
			option.setName("nickname").setDescription("The new nickname, leave it empty to reset it").setMaxLength(MAX_NICKNAME_LENGTH),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	if (!(await HasPermission(interaction, PermissionFlagsBits.ManageNicknames))) return;

	const member = interaction.options.getMember("user") as GuildMember | null;
	if (!member) {
		await interaction.editReply(Fail("They aren't in the server."));
		return;
	}

	// changing your own nickname is fine, the other checks still apply
	const problem = member.id === interaction.user.id ? null : CheckHierarchy(interaction.member as GuildMember, member);
	if (problem) {
		await interaction.editReply(Fail(problem));
		return;
	}

	const nickname = interaction.options.getString("nickname")?.trim() || null;
	const before = member.nickname;

	try {
		await member.setNickname(nickname, `Set by ${interaction.user.username}`);
	} catch (error) {
		await interaction.editReply(Fail(`Couldn't change it: ${ExplainError(error)}`));
		return;
	}

	const now = nickname ? `**${nickname}**` : "reset";
	await interaction.editReply(Ok(`✏️ The nickname of <@${member.id}> is ${now}.`));
	await SendLog(
		interaction.client,
		interaction.guild.id,
		`<@${interaction.user.id}> changed the nickname of <@${member.id}>: ${before ? `**${before}**` : "none"} → ${nickname ? `**${nickname}**` : "none"}.`,
	);
}
