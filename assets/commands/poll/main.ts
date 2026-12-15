import type { AutocompleteInteraction, ChatInputCommandInteraction } from "discord.js";
import { InteractionContextType, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import { GetPollChoices } from "../../../features/poll.js";
import { RunSubcommand } from "../../../utils/subcommands.js";
import { builder as createBuilder } from "./create.js";
import { builder as endBuilder } from "./end.js";
import { builder as votersBuilder } from "./voters.js";

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("poll")
		.setDescription("Polls with up to 25 options, anonymous if you want")
		.setContexts(InteractionContextType.Guild)
		.addSubcommand(createBuilder)
		.addSubcommand(endBuilder)
		.addSubcommand(votersBuilder),

	// the poll option is picked from the running polls, voters leaves out the anonymous ones, and the hidden ones for everyone but the admins
	async autocomplete(interaction: AutocompleteInteraction) {
		const focused = interaction.options.getFocused(true);
		if (focused.name !== "poll" || !interaction.guildId) {
			await interaction.respond([]);
			return;
		}
		const voters = interaction.options.getSubcommand() === "voters";
		const admin = interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ?? false;
		await interaction.respond(await GetPollChoices(interaction.guildId, focused.value, (poll) => !voters || (!poll.anonymous && (!poll.hideResults || admin))));
	},

	async execute(interaction: ChatInputCommandInteraction) {
		await RunSubcommand(import.meta.url, interaction);
	},
};

export default command;
