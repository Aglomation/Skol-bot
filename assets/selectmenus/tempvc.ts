import type { UserSelectMenuInteraction } from "discord.js";
import { MessageFlags } from "discord.js";
import { GetPanelChannel, InviteToChannel, VOICE_PANEL_ID } from "../../features/tempVoice.js";
import { OkUnless } from "../../utils/embeds.js";

const selectMenu: SelectMenu = {
	data: { customId: VOICE_PANEL_ID },

	async execute(interaction: UserSelectMenuInteraction<"cached">) {
		const channel = await GetPanelChannel(interaction);
		if (!channel) return;

		await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		const [userId] = interaction.values;
		await interaction.editReply(OkUnless(await InviteToChannel(channel, userId), `Invited <@${userId}>, they can always see and join it.`));
	},
};

export default selectMenu;
