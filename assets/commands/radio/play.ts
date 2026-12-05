import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { FindSource } from "../../../features/radio/catalog.js";
import { Fail } from "../../../utils/embeds.js";
import { PlayForMember } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("play")
		.setDescription("Play a radio station in your voice channel")
		.addStringOption((option) => option.setName("station").setDescription("P1, P3, P4 Göteborg or any other station, search for it").setAutocomplete(true).setRequired(true));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const source = await FindSource(interaction.options.getString("station", true));
	if (!source || source.kind === "episode") {
		await interaction.editReply(Fail("I can't find that station, pick one from the list."));
		return;
	}

	await PlayForMember(interaction, source);
}
