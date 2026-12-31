import type { StringSelectMenuInteraction } from "discord.js";
import { BuildHelpTopic, HELP_ID } from "../../features/help.js";

const selectMenu: SelectMenu = {
	data: { customId: HELP_ID },

	async execute(interaction: StringSelectMenuInteraction) {
		await interaction.update(BuildHelpTopic(interaction.client, interaction.memberPermissions, interaction.values[0]));
	},
};

export default selectMenu;
