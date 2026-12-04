import type { ButtonInteraction } from "discord.js";
import { Info } from "../../utils/embeds.js";
import { GenerateBirthdayPage } from "../commands/birthday/list.js";

const button: Button = {
	data: {
		customId: "birthdaychangepage",
	},
	async execute(
		interaction: ButtonInteraction,
	): Promise<void> {
		const page = parseInt(interaction.customId.split(":")[1], 10) || 1;

		const pageData = await GenerateBirthdayPage(page, interaction.guild);

		if (!pageData) {
			await interaction.update({ ...Info("No birthdays found."), components: [] });
			return;
		}

		await interaction.update(pageData);
	},
};

export default button;
