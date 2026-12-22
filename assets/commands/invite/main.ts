import type { ChatInputCommandInteraction } from "discord.js";
import { InteractionContextType, SlashCommandBuilder } from "discord.js";
import { RunSubcommand } from "../../../utils/subcommands.js";
import { builder as leaderboardBuilder } from "./leaderboard.js";
import { builder as whoBuilder } from "./who.js";

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("invite")
		.setDescription("Who invited whom")
		.setContexts(InteractionContextType.Guild)
		.addSubcommand(leaderboardBuilder)
		.addSubcommand(whoBuilder),

	async execute(interaction: ChatInputCommandInteraction) {
		await RunSubcommand(import.meta.url, interaction);
	},
};

export default command;
