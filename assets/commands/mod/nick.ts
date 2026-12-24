import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { Fail, OkUnless } from "../../../utils/embeds.js";
import { Attempt } from "../../../utils/errorText.js";
import { LogAction } from "../../../utils/logChannel.js";
import { UserOption } from "../../../utils/options.js";
import { CheckHierarchy } from "../../../utils/permissions.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";

const MAX_NICKNAME_LENGTH = 32;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("nick")
		.setDescription("Change or reset a member's nickname")
		.addUserOption(UserOption("The member"))
		.addStringOption((option) =>
			option.setName("nickname").setDescription("The new nickname, leave it empty to reset it").setMaxLength(MAX_NICKNAME_LENGTH),
		);

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.ManageNicknames))) return;

	const member = interaction.options.getMember("user");
	if (!member) {
		await interaction.editReply(Fail("They aren't in the server."));
		return;
	}

	const refusal = member.id === interaction.user.id ? null : CheckHierarchy(interaction.member, member);
	if (refusal) {
		await interaction.editReply(Fail(refusal));
		return;
	}

	const nickname = interaction.options.getString("nickname")?.trim() || null;
	const before = member.nickname;

	const problem = await Attempt("change the nickname", member.setNickname(nickname, `Set by ${interaction.user.username}`));
	await interaction.editReply(OkUnless(problem, `The nickname of <@${member.id}> is ${nickname ? `**${nickname}**` : "reset"}.`));
	if (problem) return;

	const Name = (name: string | null) => (name ? `**${name}**` : "none");
	await LogAction(interaction, `changed the nickname of <@${member.id}>: ${Name(before)} → ${Name(nickname)}.`);
}
