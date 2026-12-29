import { BuildColorPage, COLOR_PAGE_BUTTON_ID } from "../../features/colorRoles.js";
import { PageFromId } from "../../utils/components.js";

const button: Button = {
	data: { customId: COLOR_PAGE_BUTTON_ID },

	async execute(interaction: GuildButtonInteraction) {
		await interaction.deferUpdate();
		await interaction.editReply(await BuildColorPage(interaction.guild, PageFromId(interaction.customId)));
	},
};

export default button;
