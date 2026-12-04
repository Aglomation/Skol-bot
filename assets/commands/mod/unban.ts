import type {
	ChatInputCommandInteraction,
	SlashCommandSubcommandBuilder,
} from "discord.js";
import {
	MessageFlags,
	PermissionFlagsBits,
} from "discord.js";
import { COLORS, Fail, Ok, Warn } from "../../../utils/embeds.js";
import { SendLog } from "../../../utils/logChannel.js";
import { AddModAction, GetActiveBan, SERVER_INVITE } from "../../../utils/moderationManager.js";
import { HasPermission } from "../../../utils/permissions.js";
import { GetProfile } from "../../../utils/profileManager.js";
import { ModDm, SendModDm } from "../moderation/shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
		.setName("unban")
		.setDescription("Removes a user from the ban list")
		.addUserOption((option) =>
			option.setName("user").setDescription("User to unban").setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("reason")
				.setDescription("Reason for the unban")
				.setMaxLength(400)
				.setRequired(true),
		)

export default async function command(
	interaction: ChatInputCommandInteraction
) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	if (!interaction.guild) {
		await interaction.editReply(Fail("This command only works in a server."));
		return;
	}

	if (!(await HasPermission(interaction, PermissionFlagsBits.BanMembers))) return;

	const user = interaction.options.getUser("user", true);
	const reason = interaction.options.getString("reason", true);
	const profile = await GetProfile(user.id, interaction.guild.id);

	if (!GetActiveBan(profile)) {
		await interaction.editReply(Warn("They aren't on the ban list."));
		return;
	}

	const dmSent = await SendModDm(
		user,
		ModDm(COLORS.success, `🕊️ Unbanned from ${interaction.guild.name}`, [
			{ name: "Reason", value: reason },
			{ name: "Rejoin", value: SERVER_INVITE },
		], "Questions? Reply here and the staff will see it."),
	);

	// save it in the moderation history
	const caseNumber = await AddModAction(user.id, interaction.guild.id, {
		type: "unban",
		by: interaction.user.id,
		reason,
		...(dmSent ? {} : { dm: false }),
	});

	if (caseNumber === null) {
		await interaction.editReply(Fail("Couldn't save the unban, they're still on the ban list. They may have gotten the DM, try again."));
		return;
	}

	await interaction.editReply(Ok(`**${user.tag}** was unbanned. (case #${caseNumber})`));

	await SendLog(interaction.client, interaction.guild.id, `<@${user.id}> has been unbanned by <@${interaction.user.id}> for the reason: ${reason} (case #${caseNumber})`);
};
