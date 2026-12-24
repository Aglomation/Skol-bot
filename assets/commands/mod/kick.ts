import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { COLORS, Fail } from "../../../utils/embeds.js";
import { CouldNot } from "../../../utils/errorText.js";
import { HistoryRow, ModDm, SendDirectMessage } from "../../../utils/modDm.js";
import { UserOption } from "../../../utils/options.js";
import { AnnounceOption, FinishModRequest, ReasonOption, RecordCase, SERVER_INVITE, StartModRequest } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("kick")
		.setDescription("Kick a user, they can join again")
		.addUserOption(UserOption("User to kick"))
		.addStringOption(ReasonOption("kick"))
		.addBooleanOption(AnnounceOption);

export default async function command(interaction: GuildCommandInteraction) {
	const request = await StartModRequest(interaction, PermissionFlagsBits.KickMembers);
	if (!request) return;

	const { member, user, guild, reason } = request;
	if (!member) {
		await interaction.editReply(Fail("They aren't in this server."));
		return;
	}
	if (!member.kickable) {
		await interaction.editReply(Fail("I can't kick them, their role is above mine or they own the server."));
		return;
	}

	try {
		// before the kick, after it we share no server and the dm wouldn't arrive
		const dm = await SendDirectMessage(
			user,
			ModDm(COLORS.error, `👢 Kicked from ${guild.name}`, [
				{ name: "Reason", value: reason },
				{ name: "Rejoin", value: SERVER_INVITE },
			]),
			[HistoryRow(guild.id)],
		);

		await member.kick(`Kicked by ${interaction.user.tag} for the reason: ${reason}`);

		const caseNumber = await RecordCase(request, "kick", { dm });
		await FinishModRequest(request, caseNumber, { done: "kicked", unsaved: "it's not in their history" });
	} catch (error) {
		await interaction.editReply(Fail(CouldNot("kick them", error)));
	}
}
