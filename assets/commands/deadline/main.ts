import { InteractionContextType, SlashCommandBuilder } from "discord.js";
import { Deadlines } from "../../../features/deadlines.js";
import { Suggest } from "../../../utils/choices.js";
import { RunSubcommand } from "../../../utils/subcommands.js";
import { builder as addBuilder } from "./add.js";
import { builder as doneBuilder } from "./done.js";
import { builder as listBuilder } from "./list.js";

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("deadline")
		.setDescription("Keep track of your school deadlines, with a DM the day before")
		.setContexts(InteractionContextType.Guild)
		.addSubcommand(addBuilder)
		.addSubcommand(listBuilder)
		.addSubcommand(doneBuilder),

	autocomplete: Suggest({ deadline: (typed, { guildId, user }) => Deadlines.Choices(guildId, user.id, typed) }),

	execute: (interaction) => RunSubcommand(import.meta.url, interaction),
};

export default command;
