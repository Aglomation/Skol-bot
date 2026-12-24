import { InteractionContextType, SlashCommandBuilder } from "discord.js";
import { GetGameChoices } from "../../../features/lfg.js";
import { Suggest } from "../../../utils/choices.js";
import { RunSubcommand } from "../../../utils/subcommands.js";
import { builder as createBuilder } from "./create.js";
import { builder as listBuilder } from "./list.js";

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("lfg")
		.setDescription("Find people to play with")
		.setContexts(InteractionContextType.Guild)
		.addSubcommand(createBuilder)
		.addSubcommand(listBuilder),

	autocomplete: Suggest({ game: (typed, { guildId }) => GetGameChoices(guildId, typed) }),

	execute: (interaction) => RunSubcommand(import.meta.url, interaction),
};

export default command;
