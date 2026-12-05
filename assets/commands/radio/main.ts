import type { AutocompleteInteraction, ChatInputCommandInteraction } from "discord.js";
import { InteractionContextType, SlashCommandBuilder } from "discord.js";
import { RunSubcommand } from "../../../utils/subcommands.js";
import { builder as dokumentarBuilder } from "./dokumentär.js";
import { builder as nowBuilder } from "./now.js";
import { builder as playBuilder } from "./play.js";
import { builder as seekBuilder } from "./seek.js";
import { EpisodeChoices, StationChoices } from "./shared.js";
import { builder as sleepBuilder } from "./sleep.js";
import { builder as stopBuilder } from "./stop.js";

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("radio")
		.setDescription("Radio and documentaries in your voice channel")
		.setContexts(InteractionContextType.Guild)
		.addSubcommand(playBuilder)
		.addSubcommand(dokumentarBuilder)
		.addSubcommand(seekBuilder)
		.addSubcommand(nowBuilder)
		.addSubcommand(sleepBuilder)
		.addSubcommand(stopBuilder),

	async autocomplete(interaction: AutocompleteInteraction) {
		const focused = interaction.options.getFocused(true);
		if (focused.name === "station") await interaction.respond(await StationChoices(interaction, focused.value));
		else if (focused.name === "episode") await interaction.respond(await EpisodeChoices(interaction, focused.value));
		else await interaction.respond([]);
	},

	async execute(interaction: ChatInputCommandInteraction) {
		await RunSubcommand(import.meta.url, interaction);
	},
};

export default command;
