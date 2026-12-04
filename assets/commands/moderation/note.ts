import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { SendLog } from "../../../utils/logChannel.js";
import { AddModAction } from "../../../utils/moderationManager.js";
import { HasPermission } from "../../../utils/permissions.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("note")
		.setDescription("Add a staff-note (the user is not told)")
		.addUserOption((option) =>
			option.setName("user").setDescription("User to add the note to").setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("note")
				.setDescription("The note")
				.setMaxLength(500)
				.setRequired(true),
		);

export default async function command(
	interaction: ChatInputCommandInteraction
) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	if (!(await HasPermission(interaction, PermissionFlagsBits.ModerateMembers))) return;

	const user = interaction.options.getUser("user", true);
	const note = interaction.options.getString("note", true);

	const caseNumber = await AddModAction(user.id, interaction.guild.id, {
		type: "note",
		by: interaction.user.id,
		reason: note,
	});

	if (!caseNumber) {
		await interaction.editReply(Fail("Couldn't save the note, check the console."));
		return;
	}

	await interaction.editReply(Ok(`📝 Note added to **${user.tag}**. (case #${caseNumber})`));

	await SendLog(interaction.client, interaction.guild.id, `${interaction.user.tag} added a note to <@${user.id}>: ${note} (case #${caseNumber})`);
}
