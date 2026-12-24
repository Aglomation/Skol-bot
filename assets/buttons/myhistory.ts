import type { ButtonInteraction } from "discord.js";
import { MessageFlags } from "discord.js";
import { ShowOwnHistory } from "../../features/modHistory.js";
import { HISTORY_BUTTON_ID } from "../../utils/modDm.js";

const button: Button = {
	data: { customId: HISTORY_BUTTON_ID },

	async execute(interaction: ButtonInteraction) {
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		const [, guildId] = interaction.customId.split(":");
		await ShowOwnHistory(interaction, guildId);
	},
};

export default button;
