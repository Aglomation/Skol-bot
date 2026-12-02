import type { AutocompleteInteraction, ChatInputCommandInteraction } from "discord.js";
import { InteractionContextType, SlashCommandBuilder } from "discord.js";
import { GetGiveawayChoices } from "../../../features/giveaway.js";
import { RunSubcommand } from "../../../utils/subcommands.js";
import { builder as cancelBuilder } from "./cancel.js";
import { builder as endBuilder } from "./end.js";
import { builder as entriesBuilder } from "./entries.js";
import { builder as extendBuilder } from "./extend.js";
import { builder as listBuilder } from "./list.js";
import { builder as rerollBuilder } from "./reroll.js";
import { builder as startBuilder } from "./start.js";

// reroll looks at the giveaways that ended, entries at all of them, and the others at the running ones
function ChoiceKind(subcommand: string): "active" | "ended" | "all" {
	if (subcommand === "reroll") return "ended";
	if (subcommand === "entries") return "all";
	return "active";
}

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("giveaway")
		.setDescription("Run giveaways, people enter by pressing a button")
		.setContexts(InteractionContextType.Guild)
		.addSubcommand(startBuilder)
		.addSubcommand(endBuilder)
		.addSubcommand(extendBuilder)
		.addSubcommand(rerollBuilder)
		.addSubcommand(cancelBuilder)
		.addSubcommand(entriesBuilder)
		.addSubcommand(listBuilder),

	// the giveaway option of end, extend, reroll, cancel and entries is picked from a list
	async autocomplete(interaction: AutocompleteInteraction) {
		const focused = interaction.options.getFocused(true);
		if (focused.name !== "giveaway" || !interaction.guildId) {
			await interaction.respond([]);
			return;
		}

		await interaction.respond(await GetGiveawayChoices(interaction.guildId, ChoiceKind(interaction.options.getSubcommand()), focused.value));
	},

	async execute(interaction: ChatInputCommandInteraction) {
		await RunSubcommand(import.meta.url, interaction);
	},
};

export default command;
