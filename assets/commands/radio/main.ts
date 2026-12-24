import { InteractionContextType, SlashCommandBuilder } from "discord.js";
import { Suggest } from "../../../utils/choices.js";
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

	autocomplete: Suggest({ station: StationChoices, episode: EpisodeChoices }),

	execute: (interaction) => RunSubcommand(import.meta.url, interaction),
};

export default command;
