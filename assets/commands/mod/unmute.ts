import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { COLORS, Fail, Ok, Warn } from "../../../utils/embeds.js";
import { SendLog } from "../../../utils/logChannel.js";
import { GetActiveMute, NoteBotTimeoutChange } from "../../../utils/moderationManager.js";
import { CheckHierarchy } from "../../../utils/permissions.js";
import { GetProfile } from "../../../utils/profileManager.js";
import { CaseLabel, ModDm, RecordCase, SendDirectMessage, StartModRequest } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("unmute")
		.setDescription("Unmutes a user (timeout)")
		.addUserOption((option) =>
			option.setName("user").setDescription("User to unmute").setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("reason")
				.setDescription("Reason for the unmute")
				.setMaxLength(400)
				.setRequired(true),
		)
		.addBooleanOption((option) =>
			option
				.setName("announce")
				.setDescription("Whether to send the unmute command publicly or not")
				.setRequired(false)
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	const request = await StartModRequest(interaction, PermissionFlagsBits.ModerateMembers);
	if (!request) return;

	const { member, user, guild, reason } = request;

	// someone who left can still have a mute going (it is put back when they join), this is how it is cleared
	const profile = await GetProfile(user.id, guild.id);
	if (!GetActiveMute(profile) && !member?.isCommunicationDisabled()) {
		await interaction.editReply(Warn(member ? "They aren't muted." : "They aren't in the server and have no active mute."));
		return;
	}

	const hierarchyError = member ? CheckHierarchy(request.moderator, member) : null;
	if (hierarchyError) {
		await interaction.editReply(Fail(hierarchyError));
		return;
	}

	try {
		NoteBotTimeoutChange(guild.id, user.id);
		await member?.timeout(null, `Unmuted by ${interaction.user.tag} for the reason: ${reason}`);

		const dmSent = await SendDirectMessage(
			user,
			ModDm(COLORS.success, `🔊 Unmuted in ${guild.name}`, [{ name: "Reason", value: reason }], "You can talk again :D"),
		);
		const caseNumber = await RecordCase(request, "unmute", { dmSent });

		await interaction.editReply(
			(caseNumber === null ? Warn : Ok)(
				`**${user.tag}** was unmuted. (${CaseLabel(caseNumber)})` +
					(caseNumber === null ? "\nCouldn't save it, so their history still says muted." : "") +
					(member ? "" : "\nNot in the server, they won't be muted when they join."),
			),
		);
		await SendLog(interaction.client, guild.id, `${interaction.user.tag} has unmuted <@${user.id}> for the reason: ${reason} (${CaseLabel(caseNumber)})`);
	} catch (error) {
		console.error(error);
		await interaction.editReply(Fail("Couldn't unmute them, check that my role is high enough."));
	}
}
