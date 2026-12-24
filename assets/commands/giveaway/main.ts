import { InteractionContextType, SlashCommandBuilder } from "discord.js";
import { GetGiveawayChoices } from "../../../features/giveaway.js";
import { Suggest } from "../../../utils/choices.js";
import { RunSubcommand } from "../../../utils/subcommands.js";
import { builder as cancelBuilder } from "./cancel.js";
import { builder as endBuilder } from "./end.js";
import { builder as entriesBuilder } from "./entries.js";
import { builder as extendBuilder } from "./extend.js";
import { builder as listBuilder } from "./list.js";
import { builder as rerollBuilder } from "./reroll.js";
import { builder as startBuilder } from "./start.js";

function ChoiceKind(subcommand: string): "active" | "ended" | "all" {
	if (subcommand === "reroll") return "ended";
	if (subcommand === "entries") return "all";
	return "active";
}

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("giveaway")
		.setDescription("Run giveaways")
		.setContexts(InteractionContextType.Guild)
		.addSubcommand(startBuilder)
		.addSubcommand(endBuilder)
		.addSubcommand(extendBuilder)
		.addSubcommand(rerollBuilder)
		.addSubcommand(cancelBuilder)
		.addSubcommand(entriesBuilder)
		.addSubcommand(listBuilder),

	autocomplete: Suggest({
		giveaway: (typed, { guildId, options }) => GetGiveawayChoices(guildId, ChoiceKind(options.getSubcommand()), typed),
	}),

	execute: (interaction) => RunSubcommand(import.meta.url, interaction),
};

export default command;
