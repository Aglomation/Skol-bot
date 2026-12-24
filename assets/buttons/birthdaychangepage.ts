import { GenerateBirthdayPage } from "../../features/birthdayList.js";
import { PageFromId } from "../../utils/components.js";
import { Info } from "../../utils/embeds.js";

const button: Button = {
	data: { customId: "birthdaychangepage" },

	async execute(interaction: GuildButtonInteraction) {
		await interaction.deferUpdate();
		await interaction.editReply((await GenerateBirthdayPage(interaction.guild, PageFromId(interaction.customId))) ?? Info("No birthdays found."));
	},
};

export default button;
