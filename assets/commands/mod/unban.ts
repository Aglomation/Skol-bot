import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { COLORS, Fail, Ok, Warn } from "../../../utils/embeds.js";
import { SendLog } from "../../../utils/logChannel.js";
import { GetActiveBan } from "../../../utils/moderationManager.js";
import { GetProfileStrict } from "../../../utils/profileManager.js";
import { ModDm, SendDirectMessage } from "../../../utils/modDm.js";
import { RecordCase, SERVER_INVITE, StartModRequest } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("unban")
		.setDescription("Unban a user")
		.addUserOption((option) =>
			option.setName("user").setDescription("User to unban").setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("reason")
				.setDescription("Reason for the unban")
				.setMaxLength(400)
				.setRequired(true),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	const request = await StartModRequest(interaction, PermissionFlagsBits.BanMembers);
	if (!request) return;

	const { user, guild, reason } = request;
	const profile = await GetProfileStrict(user.id, guild.id).catch(() => undefined);
	if (profile === undefined) {
		await interaction.editReply(Fail("Couldn't read the database, try again in a moment."));
		return;
	}
	if (!GetActiveBan(profile)) {
		await interaction.editReply(Warn("They aren't on the ban list."));
		return;
	}

	const dmSent = await SendDirectMessage(
		user,
		ModDm(COLORS.success, `🕊️ Unbanned from ${guild.name}`, [
			{ name: "Reason", value: reason },
			{ name: "Rejoin", value: SERVER_INVITE },
		], "Questions? Reply here and the staff will see it."),
	);

	const caseNumber = await RecordCase(request, "unban", { dmSent });
	if (caseNumber === null) {
		await interaction.editReply(Fail("Couldn't save the unban, they're still on the ban list. They may have gotten the DM, try again."));
		return;
	}

	await interaction.editReply(Ok(`**${user.tag}** is unbanned (case #${caseNumber}).`));
	await SendLog(interaction.client, guild.id, `<@${user.id}> was unbanned by <@${interaction.user.id}>. Reason: ${reason} (case #${caseNumber})`);
}
