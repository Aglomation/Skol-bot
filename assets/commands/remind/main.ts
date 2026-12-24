import { InteractionContextType, SlashCommandBuilder } from "discord.js";
import { Reminders } from "../../../features/reminders.js";
import { Suggest } from "../../../utils/choices.js";
import { RunSubcommand } from "../../../utils/subcommands.js";
import { builder as atBuilder } from "./at.js";
import { builder as deleteBuilder } from "./delete.js";
import { builder as listBuilder } from "./list.js";
import { builder as meBuilder } from "./me.js";

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("remind")
		.setDescription("Get a reminder later, in your DMs")
		.setContexts(InteractionContextType.Guild)
		.addSubcommand(meBuilder)
		.addSubcommand(atBuilder)
		.addSubcommand(listBuilder)
		.addSubcommand(deleteBuilder),

	autocomplete: Suggest({ reminder: (typed, { guildId, user }) => Reminders.Choices(guildId, user.id, typed) }),

	execute: (interaction) => RunSubcommand(import.meta.url, interaction),
};

export default command;
