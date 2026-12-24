import { GenerateBirthdayPage } from "../../features/birthdayList.js";
import { Info } from "../../utils/embeds.js";

const button: Button = {
	data: { customId: "birthdaychangepage" },

	async execute(interaction: GuildButtonInteraction) {
		const page = parseInt(interaction.customId.split(":")[1], 10) || 1;

		await interaction.deferUpdate();
		await interaction.editReply((await GenerateBirthdayPage(interaction.guild, page)) ?? Info("No birthdays found."));
	},
};

export default button;
