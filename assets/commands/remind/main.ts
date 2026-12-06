import type { AutocompleteInteraction, ChatInputCommandInteraction } from "discord.js";
import { InteractionContextType, SlashCommandBuilder } from "discord.js";
import { GetReminderChoices } from "../../../features/reminders.js";
import { builder as atBuilder } from "./at.js";
import { RunSubcommand } from "../../../utils/subcommands.js";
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

	// the reminder option of delete is picked from your own reminders
	async autocomplete(interaction: AutocompleteInteraction) {
		const focused = interaction.options.getFocused(true);
		if (focused.name !== "reminder" || !interaction.guildId) {
			await interaction.respond([]);
			return;
		}

		await interaction.respond(await GetReminderChoices(interaction.guildId, interaction.user.id, focused.value));
	},

	async execute(interaction: ChatInputCommandInteraction) {
		await RunSubcommand(import.meta.url, interaction);
	},
};

export default command;
