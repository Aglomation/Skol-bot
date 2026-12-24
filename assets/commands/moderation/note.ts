import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { LogAction } from "../../../utils/logChannel.js";
import { AddModAction } from "../../../utils/moderationManager.js";
import { UserOption } from "../../../utils/options.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("note")
		.setDescription("Add a staff note, the user isn't told")
		.addUserOption(UserOption("User to add the note to"))
		.addStringOption((option) =>
			option
				.setName("note")
				.setDescription("The note")
				.setMaxLength(500)
				.setRequired(true),
		);

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.ModerateMembers))) return;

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

	await interaction.editReply(Ok(`Note added to **${user.tag}** (case #${caseNumber}).`));

	await LogAction(interaction, `added a note to <@${user.id}>: ${note} (case #${caseNumber})`);
}
