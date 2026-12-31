import type { SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { Deadlines } from "../../../features/deadlines.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) => subcommand.setName("list").setDescription("See your deadlines, the next one first");

export default async function command(interaction: GuildCommandInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	await interaction.editReply(await Deadlines.BuildList(interaction.guild.id, interaction.user.id));
}
