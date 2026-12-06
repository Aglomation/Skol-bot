import type { MessageContextMenuCommandInteraction } from "discord.js";
import { ApplicationCommandType, ContextMenuCommandBuilder, InteractionContextType, MessageFlags } from "discord.js";
import { BuildEntriesReply, CanManageGiveaway, FindGiveaway } from "../../features/giveaway.js";
import { Fail } from "../../utils/embeds.js";

// the Apps menu of a giveaway message, the same as /giveaway entries
const contextMenu: ContextMenu = {
	data: new ContextMenuCommandBuilder().setName("Giveaway: Entries").setType(ApplicationCommandType.Message).setContexts(InteractionContextType.Guild),

	async execute(interaction: MessageContextMenuCommandInteraction) {
		if (!interaction.guild) return;
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		const giveaway = await FindGiveaway(interaction.guild.id, interaction.targetId);
		if (!giveaway) {
			await interaction.editReply(Fail("That message isn't a giveaway, or it ended more than 7 days ago."));
			return;
		}
		if (!(await CanManageGiveaway(interaction, giveaway, "see the entries of"))) return;

		await interaction.editReply(BuildEntriesReply(giveaway));
	},
};

export default contextMenu;
