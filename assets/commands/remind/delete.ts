import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { DeleteReminder } from "../../../features/reminders.js";
import { Fail, Ok } from "../../../utils/embeds.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("delete")
		.setDescription("Delete one of your reminders")
		.addStringOption((option) => option.setName("reminder").setDescription("The reminder to delete").setAutocomplete(true).setRequired(true));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const deleted = await DeleteReminder(interaction.guild.id, interaction.user.id, interaction.options.getString("reminder", true));
	if (!deleted) {
		await interaction.editReply(Fail("You have no reminder like that, pick one from the list."));
		return;
	}

	await interaction.editReply({ ...Ok(`Deleted: ${deleted.text}`, "🗑️ Reminder deleted"), allowedMentions: { parse: [] } });
}
