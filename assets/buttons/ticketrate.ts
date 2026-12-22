import type { ButtonInteraction } from "discord.js";
import { TICKET_RATING_ID } from "../../features/tickets.js";
import { Fail, Ok } from "../../utils/embeds.js";
import { SendRoutineLog } from "../../utils/logChannel.js";

const button: Button = {
	data: {
		customId: TICKET_RATING_ID,
	},
	async execute(interaction: ButtonInteraction) {
		const [, guildId, stars, claimerId] = interaction.customId.split(":");
		const rating = Number(stars);

		if (!guildId || !Number.isInteger(rating) || rating < 1 || rating > 5) {
			await interaction.update({ ...Fail("That rating didn't work."), components: [] });
			return;
		}

		await interaction.update({ ...Ok(`Thanks, you rated it ${rating}/5.`), components: [] });

		const handledBy = claimerId && claimerId !== "0" ? ` for the help of <@${claimerId}>` : "";
		await SendRoutineLog(interaction.client, guildId, `<@${interaction.user.id}> rated a ticket ${rating}/5${handledBy}.`);
	},
};

export default button;
