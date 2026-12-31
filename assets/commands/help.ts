import type { ChatInputCommandInteraction } from "discord.js";
import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { BuildHelpOverview } from "../../features/help.js";

const command: Command = {
	data: new SlashCommandBuilder().setName("help").setDescription("See what the bot can do"),

	async execute(interaction: ChatInputCommandInteraction) {
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		await interaction.editReply(BuildHelpOverview(interaction.memberPermissions));
	},
};

export default command;
