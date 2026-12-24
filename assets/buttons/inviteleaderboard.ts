import { INVITE_PAGE_BUTTON_ID, InviteLeaderboardPage } from "../../features/inviteLeaderboard.js";
import { PageFromId } from "../../utils/components.js";

const button: Button = {
	data: { customId: INVITE_PAGE_BUTTON_ID },

	async execute(interaction: GuildButtonInteraction) {
		const viewerId = interaction.message.interactionMetadata?.user.id;
		await interaction.update(await InviteLeaderboardPage(interaction.guildId, viewerId, PageFromId(interaction.customId)));
	},
};

export default button;
