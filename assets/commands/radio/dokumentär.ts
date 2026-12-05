import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { FindSource } from "../../../features/radio/catalog.js";
import { GetListener } from "../../../features/radio/listeners.js";
import { Fail } from "../../../utils/embeds.js";
import { PlayForMember } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("dokumentär")
		.setDescription("Listen to a documentary from P1, P2, P3 or P4")
		.addStringOption((option) => option.setName("episode").setDescription("Search by name, 💾 is where you stopped").setAutocomplete(true).setRequired(true))
		.addBooleanOption((option) => option.setName("from_start").setDescription("Start from the beginning instead of where you stopped"));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const source = await FindSource(interaction.options.getString("episode", true));
	if (!source || source.kind !== "episode") {
		await interaction.editReply(Fail("I can't find that episode, pick one from the list."));
		return;
	}

	// it goes on where you stopped, unless you asked for the start
	const saved = (await GetListener(interaction.guild.id, interaction.user.id)).progress[source.id] ?? 0;
	await PlayForMember(interaction, source, interaction.options.getBoolean("from_start") ? 0 : saved);
}
