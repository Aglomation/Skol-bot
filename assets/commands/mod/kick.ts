import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { COLORS, Fail, Ok, Warn } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { SendLog } from "../../../utils/logChannel.js";
import { CheckHierarchy } from "../../../utils/permissions.js";
import { ModDm, SendDirectMessage } from "../../../utils/modDm.js";
import { CaseLabel, RecordCase, SERVER_INVITE, StartModRequest } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("kick")
		.setDescription("Kick a user, they can join again")
		.addUserOption((option) =>
			option.setName("user").setDescription("User to kick").setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("reason")
				.setDescription("Reason for the kick")
				.setMaxLength(400)
				.setRequired(true),
		)
		.addBooleanOption((option) =>
			option
				.setName("announce")
				.setDescription("Show the reply to everyone in the channel")
				.setRequired(false),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	const request = await StartModRequest(interaction, PermissionFlagsBits.KickMembers);
	if (!request) return;

	const { member, user, guild, reason } = request;
	if (!member) {
		await interaction.editReply(Fail("They aren't in this server."));
		return;
	}

	const hierarchyError = CheckHierarchy(request.moderator, member);
	if (hierarchyError) {
		await interaction.editReply(Fail(hierarchyError));
		return;
	}

	if (!member.kickable) {
		await interaction.editReply(Fail("I can't kick them, their role is above mine or they own the server."));
		return;
	}

	try {
		// the dm has to come first, after the kick we share no server with them
		const dmSent = await SendDirectMessage(
			user,
			ModDm(COLORS.error, `👢 Kicked from ${guild.name}`, [
				{ name: "Reason", value: reason },
				{ name: "Rejoin", value: SERVER_INVITE },
			]),
		);

		await member.kick(`Kicked by ${interaction.user.tag} for the reason: ${reason}`);

		// saved after the kick, so a kick that failed doesn't end up in the history
		const caseNumber = await RecordCase(request, "kick", { dmSent });

		await interaction.editReply(
			(caseNumber === null ? Warn : Ok)(
				`**${user.tag}** was kicked. (${CaseLabel(caseNumber)})` +
					(caseNumber === null ? "\nCouldn't save it, so it's not in their history." : ""),
			),
		);
		await SendLog(interaction.client, guild.id, `${interaction.user.tag} kicked <@${user.id}>. Reason: ${reason} (${CaseLabel(caseNumber)})`);
	} catch (error) {
		console.error(error);
		await interaction.editReply(Fail(`Couldn't kick them: ${ExplainError(error)}`));
	}
}
