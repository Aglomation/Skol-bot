import type { SlashCommandSubcommandBuilder } from "discord.js";
import { StopRadio } from "../../../features/radio/player.js";
import { Ok } from "../../../utils/embeds.js";
import { StartRadioCommand } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) => subcommand.setName("stop").setDescription("Stop the radio and make it leave");

export default async function command(interaction: GuildCommandInteraction) {
	const session = await StartRadioCommand(interaction);
	if (!session) return;

	await StopRadio(interaction.guild.id);
	await interaction.editReply(Ok("The radio stopped."));
}
