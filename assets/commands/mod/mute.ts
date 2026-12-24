import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { ParseDuration } from "../../../utils/duration.js";
import { COLORS, Fail } from "../../../utils/embeds.js";
import { CouldNot } from "../../../utils/errorText.js";
import { DM_FOOTER, HistoryRow, ModDm, SendDirectMessage } from "../../../utils/modDm.js";
import { NoteBotTimeoutChange, TimeoutLength, UntilFromDuration } from "../../../utils/moderationManager.js";
import { UserOption } from "../../../utils/options.js";
import {
	AnnounceOption,
	DeleteMessagesOption,
	DescribeEnd,
	FindChannelsToPurge,
	FinishModRequest,
	INVALID_DURATION,
	PurgeAndLog,
	ReasonOption,
	RecordCase,
	StartModRequest,
} from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("mute")
		.setDescription("Time out a user")
		.addUserOption(UserOption("User to mute"))
		.addStringOption(ReasonOption("mute"))
		.addStringOption((option) => option.setName("duration").setDescription("How long, like 1h, 3d or inf. Over 28d is renewed by the bot").setRequired(true))
		.addStringOption(DeleteMessagesOption)
		.addBooleanOption(AnnounceOption);

export default async function command(interaction: GuildCommandInteraction) {
	const request = await StartModRequest(interaction, PermissionFlagsBits.ModerateMembers);
	if (!request) return;

	const { member, user, guild, reason } = request;
	if (!member) {
		await interaction.editReply(Fail("They aren't in this server."));
		return;
	}
	if (!member.moderatable) {
		await interaction.editReply(Fail("I can't time them out, they're an admin or their role is above mine."));
		return;
	}

	const durationMs = ParseDuration(interaction.options.getString("duration", true));
	if (!durationMs) {
		await interaction.editReply(Fail(INVALID_DURATION));
		return;
	}
	const until = UntilFromDuration(durationMs);
	const purgeMs = ParseDuration(interaction.options.getString("deletemessages") ?? "");

	try {
		NoteBotTimeoutChange(guild.id, user.id);
		await member.timeout(TimeoutLength(until), `Muted by ${interaction.user.tag} for the reason: ${reason}`);

		const dm = await SendDirectMessage(
			user,
			ModDm(COLORS.error, `🔇 Muted in ${guild.name}`, [
				{ name: "Reason", value: reason },
				{ name: "Ends", value: DescribeEnd(until) },
			], `You can't chat, react or talk in voice until then. ${DM_FOOTER}`),
			[HistoryRow(guild.id)],
		);

		const caseNumber = await RecordCase(request, "mute", { dm, until });
		await FinishModRequest(request, caseNumber, { done: "muted", until, unsaved: "it won't be refreshed or put back if they rejoin" });

		await PurgeAndLog(request, FindChannelsToPurge(member, purgeMs), purgeMs, "mute");
	} catch (error) {
		await interaction.editReply(Fail(CouldNot("mute them", error)));
	}
}
