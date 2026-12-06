import type { AutocompleteInteraction, ChatInputCommandInteraction } from "discord.js";
import { InteractionContextType, SlashCommandBuilder } from "discord.js";
import { GetDeadlineChoices } from "../../../features/deadlines.js";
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

	// the deadline option of done is picked from your own deadlines
	async autocomplete(interaction: AutocompleteInteraction) {
		const focused = interaction.options.getFocused(true);
		if (focused.name !== "deadline" || !interaction.guildId) {
			await interaction.respond([]);
			return;
		}

		await interaction.respond(await GetDeadlineChoices(interaction.guildId, interaction.user.id, focused.value));
	},

	async execute(interaction: ChatInputCommandInteraction) {
		await RunSubcommand(import.meta.url, interaction);
	},
};

export default command;
