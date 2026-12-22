import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { ParseDuration } from "../../../utils/duration.js";
import { COLORS, Fail, Ok, Warn } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { SendLog } from "../../../utils/logChannel.js";
import { NoteBotTimeoutChange, TimeoutLength, UntilFromDuration } from "../../../utils/moderationManager.js";
import { CheckHierarchy } from "../../../utils/permissions.js";
import { DM_FOOTER, ModDm, SendDirectMessage } from "../../../utils/modDm.js";
import {
	CaseLabel,
	DELETE_MESSAGES_CHOICES,
	DescribeEnd,
	DescribeEndForLog,
	ExpiresAt,
	FindChannelsToPurge,
	INVALID_DURATION,
	PurgeAndLog,
	RecordCase,
	StartModRequest,
} from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("mute")
		.setDescription("Time out a user")
		.addUserOption((option) =>
			option.setName("user").setDescription("User to mute").setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("reason")
				.setDescription("Reason for the mute")
				.setMaxLength(400)
				.setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("duration")
				.setDescription(
					"How long, like 1h, 3d or inf. Over 28d is renewed by the bot",
				)
				.setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("deletemessages")
				.setDescription("Also delete their recent messages")
				.setRequired(false)
				.setChoices(...DELETE_MESSAGES_CHOICES),
		)
		.addBooleanOption((option) =>
			option
				.setName("announce")
				.setDescription("Show the reply to everyone in the channel")
				.setRequired(false)
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	// a timeout is the moderate members permission, "mute members" is the voice mute
	const request = await StartModRequest(interaction, PermissionFlagsBits.ModerateMembers);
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

	// discord never times out admins, the timeout would fail with a confusing error
	if (!member.moderatable) {
		await interaction.editReply(Fail("I can't time them out, they're an admin or their role is above mine."));
		return;
	}

	const durationMs = ParseDuration(interaction.options.getString("duration") ?? "");
	if (!durationMs) {
		await interaction.editReply(Fail(INVALID_DURATION));
		return;
	}
	const purgeDurationMs = ParseDuration(interaction.options.getString("deletemessages") ?? "");

	try {
		// a timeout can't be longer than 28 days, a longer mute is renewed by the bot later (TimeoutLength)
		NoteBotTimeoutChange(guild.id, user.id);
		await member.timeout(TimeoutLength(UntilFromDuration(durationMs)), `Muted by ${interaction.user.tag} for the reason: ${reason}`);
		const expiresAt = ExpiresAt(durationMs);

		const dmSent = await SendDirectMessage(
			user,
			ModDm(COLORS.error, `🔇 Muted in ${guild.name}`, [
				{ name: "Reason", value: reason },
				{ name: "Ends", value: DescribeEnd(expiresAt) },
			], `You can't chat, react or talk in voice until then. ${DM_FOOTER}`),
		);

		const caseNumber = await RecordCase(request, "mute", { dmSent, until: UntilFromDuration(durationMs) });

		await interaction.editReply(
			(caseNumber === null ? Warn : Ok)(
				`**${user.tag}** was muted. (${CaseLabel(caseNumber)})` +
					(caseNumber === null ? "\nCouldn't save it, so it won't be refreshed or put back if they rejoin." : ""),
			),
		);
		await SendLog(interaction.client, guild.id, `${interaction.user.tag} muted <@${user.id}> until ${DescribeEndForLog(expiresAt)}. Reason: ${reason} (${CaseLabel(caseNumber)})`);

		await PurgeAndLog(request, FindChannelsToPurge(member, purgeDurationMs), purgeDurationMs, "mute");
	} catch (error) {
		console.error(error);
		await interaction.editReply(Fail(`Couldn't mute them: ${ExplainError(error)}`));
	}
}
