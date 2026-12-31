import type { SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { Reminders } from "../../../features/reminders.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) => subcommand.setName("list").setDescription("See your reminders");

export default async function command(interaction: GuildCommandInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	await interaction.editReply(await Reminders.BuildList(interaction.guild.id, interaction.user.id));
}
