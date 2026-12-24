import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { COLORS, Fail, Warn } from "../../../utils/embeds.js";
import { ModDm, QUESTIONS_FOOTER, SendDirectMessage } from "../../../utils/modDm.js";
import { GetActiveBan } from "../../../utils/moderationManager.js";
import { UserOption } from "../../../utils/options.js";
import { DATABASE_ERROR, GetProfileStrict } from "../../../utils/profileManager.js";
import { FinishModRequest, ReasonOption, RecordCase, SERVER_INVITE, StartModRequest } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand.setName("unban").setDescription("Unban a user").addUserOption(UserOption("User to unban")).addStringOption(ReasonOption("unban"));

export default async function command(interaction: GuildCommandInteraction) {
	const request = await StartModRequest(interaction, PermissionFlagsBits.BanMembers);
	if (!request) return;

	const { user, guild, reason } = request;
	const profile = await GetProfileStrict(user.id, guild.id).catch(() => undefined);
	if (profile === undefined) {
		await interaction.editReply(Fail(DATABASE_ERROR));
		return;
	}
	if (!GetActiveBan(profile)) {
		await interaction.editReply(Warn("They aren't on the ban list."));
		return;
	}

	const dm = await SendDirectMessage(
		user,
		ModDm(COLORS.success, `🕊️ Unbanned from ${guild.name}`, [
			{ name: "Reason", value: reason },
			{ name: "Rejoin", value: SERVER_INVITE },
		], QUESTIONS_FOOTER),
	);

	const caseNumber = await RecordCase(request, "unban", { dm });
	if (caseNumber === null) {
		await interaction.editReply(Fail("Couldn't save the unban, they're still on the ban list. They may have gotten the DM, try again."));
		return;
	}
	await FinishModRequest(request, caseNumber, { done: "unbanned" });
}
