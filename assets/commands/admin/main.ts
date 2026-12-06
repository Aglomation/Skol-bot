import type { AutocompleteInteraction, ChatInputCommandInteraction } from "discord.js";
import { InteractionContextType, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";

import { GetBreakChoices } from "../../../features/breaks.js";
import { RunSubcommand } from "../../../utils/subcommands.js";

import { builder as lookupBuilder } from "./lookup.js";
import { builder as lovBuilder } from "./lov.js";
import { builder as postBuilder } from "./post.js";
import { builder as senddmBuilder } from "./senddm.js";
import { builder as statusBuilder } from "./status.js";
import { builder as stickyBuilder } from "./sticky.js";
import { builder as verifyBuilder } from "./verify.js";

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("admin")
		.setDescription("Admin tools: lookups, posts, stickies, breaks and verification")
		.setContexts(InteractionContextType.Guild)
		.setDefaultMemberPermissions(PermissionFlagsBits.Administrator)

		.addSubcommand(lookupBuilder)
		.addSubcommand(senddmBuilder)
		.addSubcommand(statusBuilder)
		.addSubcommandGroup(postBuilder)
		.addSubcommandGroup(verifyBuilder)
		.addSubcommandGroup(lovBuilder)
		.addSubcommandGroup(stickyBuilder),

	// the break option of lov remove is picked from the added breaks
	async autocomplete(interaction: AutocompleteInteraction) {
		const focused = interaction.options.getFocused(true);
		if (focused.name !== "break" || !interaction.guildId) {
			await interaction.respond([]);
			return;
		}

		await interaction.respond(await GetBreakChoices(interaction.guildId, focused.value));
	},

	async execute(interaction: ChatInputCommandInteraction) {
		await RunSubcommand(import.meta.url, interaction);
	},
};

export default command;
