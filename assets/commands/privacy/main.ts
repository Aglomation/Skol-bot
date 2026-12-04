import type { ChatInputCommandInteraction } from "discord.js";
import { InteractionContextType, SlashCommandBuilder } from "discord.js";

import { RunSubcommand } from "../../../utils/subcommands.js";

import { builder as deletemeBuilder } from "./deleteme.js";
import { builder as mydataBuilder } from "./mydata.js";
import { builder as optionsBuilder } from "./options.js";
import { builder as policyBuilder } from "./policy.js";

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("privacy")
		.setDescription("Handles your privacy preferences")
		.setContexts(InteractionContextType.Guild)
		.addSubcommand(policyBuilder)
        .addSubcommand(optionsBuilder)
        .addSubcommand(deletemeBuilder)
        .addSubcommand(mydataBuilder),

	async execute(interaction: ChatInputCommandInteraction) {
		await RunSubcommand(import.meta.url, interaction);
	},
};

export default command;
