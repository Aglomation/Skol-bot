import type { ButtonInteraction } from "discord.js";
import { TICKET_RATING_ID } from "../../features/tickets/close.js";
import { Ok } from "../../utils/embeds.js";
import { SendRoutineLog } from "../../utils/logChannel.js";

const button: Button = {
	data: { customId: TICKET_RATING_ID },

	async execute(interaction: ButtonInteraction) {
		const [, guildId, stars, claimerId] = interaction.customId.split(":");
		await interaction.update(Ok(`Thanks, you rated it ${stars}/5.`));

		const handledBy = claimerId !== "0" ? ` for the help of <@${claimerId}>` : "";
		await SendRoutineLog(interaction.client, guildId, `<@${interaction.user.id}> rated a ticket ${stars}/5${handledBy}.`);
	},
};

export default button;
