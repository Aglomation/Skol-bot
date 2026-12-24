import type { SlashCommandStringOption } from "discord.js";
import { AddReminder } from "../../../features/reminders.js";
import { Fail, Ok } from "../../../utils/embeds.js";

export const AboutOption = (option: SlashCommandStringOption) => option.setName("about").setDescription("What to remind you about").setMaxLength(300).setRequired(true);

export async function SetReminder(interaction: GuildCommandInteraction, dueAt: number, when: string): Promise<void> {
	const reminder = await AddReminder({
		userId: interaction.user.id,
		guildId: interaction.guild.id,
		channelId: interaction.channelId,
		text: interaction.options.getString("about", true),
		dueAt,
	});

	await interaction.editReply(
		typeof reminder === "string" ? Fail(reminder) : Ok(`I'll remind you ${when}.\n-# In your DMs, or here if they're closed.`, "Reminder set"),
	);
}
