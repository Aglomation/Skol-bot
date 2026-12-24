import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { Succeeded } from "../../../utils/async.js";
import { ParseDuration } from "../../../utils/duration.js";
import { COLORS, Fail, Ok, Warn } from "../../../utils/embeds.js";
import { CouldNot } from "../../../utils/errorText.js";
import { LogAction } from "../../../utils/logChannel.js";
import { HistoryRow, ModDm, SendDirectMessage } from "../../../utils/modDm.js";
import { GetActiveBan, UntilFromDuration } from "../../../utils/moderationManager.js";
import { UserOption } from "../../../utils/options.js";
import { GetProfile } from "../../../utils/profileManager.js";
import type { ModRequest } from "./shared.js";
import {
	AnnounceOption,
	DeleteMessagesOption,
	DescribeEnd,
	DescribeEndForLog,
	FindChannelsToPurge,
	FinishModRequest,
	INVALID_DURATION,
	PurgeAndLog,
	ReasonOption,
	RecordCase,
	SERVER_INVITE,
	StartModRequest,
} from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("ban")
		.setDescription("Ban a user from the server")
		.addUserOption(UserOption("User to ban"))
		.addStringOption(ReasonOption("ban"))
		.addStringOption((option) => option.setName("duration").setDescription("How long, like 12h, 7d, 1mo or inf").setRequired(true))
		.addStringOption(DeleteMessagesOption)
		.addBooleanOption(AnnounceOption);

export default async function command(interaction: GuildCommandInteraction) {
	const request = await StartModRequest(interaction, PermissionFlagsBits.BanMembers);
	if (!request) return;

	const durationMs = ParseDuration(interaction.options.getString("duration", true));
	if (!durationMs) {
		await interaction.editReply(Fail(INVALID_DURATION));
		return;
	}

	const until = UntilFromDuration(durationMs);
	if (GetActiveBan(await GetProfile(request.user.id, request.guild.id))) await ChangeBan(request, until);
	else await CreateBan(request, until);
}

const KickBanned = ({ interaction, member, reason }: ModRequest): Promise<boolean> =>
	member ? Succeeded(member.kick(`Banned by ${interaction.user.tag} for the reason: ${reason}`)) : Promise.resolve(true);

async function ChangeBan(request: ModRequest, until: number | null) {
	const { interaction, guild, user, member, reason } = request;

	const dm = await SendDirectMessage(
		user,
		ModDm(COLORS.error, `🔨 Your ban on ${guild.name} was changed`, [
			{ name: "New reason", value: reason },
			{ name: "Now ends", value: DescribeEnd(until) },
		]),
		[HistoryRow(guild.id)],
	);

	const caseNumber = await RecordCase(request, "softban", { dm, until });
	if (caseNumber === null) {
		await interaction.editReply(Fail("Couldn't save the change, the ban is unchanged. They may have gotten the DM, try again."));
		return;
	}

	const kicked = await KickBanned(request);
	const stillHere = kicked ? "They were still in the server, so I kicked them." : "They're still in the server and I couldn't kick them, do it by hand.";

	await interaction.editReply((kicked ? Ok : Warn)(`**${user.tag}** was already banned, ban updated. (case #${caseNumber})${member ? `\n${stillHere}` : ""}`));
	await LogAction(interaction, `changed the ban of <@${user.id}>, now until ${DescribeEndForLog(until)}. Reason: ${reason} (case #${caseNumber})`);
}

/** Not a real (IP) ban: it is a saved case, and the bot kicks anyone who joins with an active one */
async function CreateBan(request: ModRequest, until: number | null) {
	const { interaction, guild, user, member, reason } = request;
	const purgeMs = ParseDuration(interaction.options.getString("deletemessages") ?? "");

	if (member && !member.kickable) {
		await interaction.editReply(Fail("I can't ban them, their role is above mine or they own the server."));
		return;
	}

	try {
		const dm = await SendDirectMessage(
			user,
			ModDm(COLORS.error, `🔨 Banned from ${guild.name}`, [
				{ name: "Reason", value: reason },
				{ name: "Ends", value: DescribeEnd(until) },
				...(until ? [{ name: "Rejoin", value: `When it ends: ${SERVER_INVITE}` }] : []),
			]),
			[HistoryRow(guild.id)],
		);

		const channelsToPurge = FindChannelsToPurge(member, purgeMs);

		// saved before the kick, so they can't rejoin in between
		const caseNumber = await RecordCase(request, "softban", { dm, until });
		if (caseNumber === null) {
			await interaction.editReply(Fail("Couldn't save the ban, so I didn't kick them. They may have gotten the DM, try again."));
			return;
		}

		const kicked = await KickBanned(request);
		await FinishModRequest(request, caseNumber, {
			done: "banned",
			until,
			partlyFailed: !kicked,
			notes: [
				member ? null : `Not in the server, they'll be kicked if they join.${purgeMs ? " No messages were deleted." : ""}`,
				kicked ? null : "Ban saved, but I couldn't kick them, do it by hand.",
			],
		});

		await PurgeAndLog(request, channelsToPurge, purgeMs, "ban");
	} catch (error) {
		await interaction.editReply(Fail(CouldNot("ban them", error)));
	}
}
