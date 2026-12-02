import type { MessageContextMenuCommandInteraction } from "discord.js";
import { ApplicationCommandType, ContextMenuCommandBuilder, InteractionContextType, MessageFlags } from "discord.js";
import { CanManageGiveaway, FindGiveaway, IsActive, RerollGiveaway } from "../../features/giveaway.js";
import { ExplainError } from "../../utils/errorText.js";

// the Apps menu of a giveaway message, the same as /giveaway reroll for one new winner (a menu has no options, use the command for more)
const contextMenu: ContextMenu = {
	data: new ContextMenuCommandBuilder().setName("Giveaway: Reroll").setType(ApplicationCommandType.Message).setContexts(InteractionContextType.Guild),

	async execute(interaction: MessageContextMenuCommandInteraction) {
		if (!interaction.guild) return;
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		const giveaway = await FindGiveaway(interaction.guild.id, interaction.targetId);
		if (!giveaway) {
			await interaction.editReply("That message isn't a giveaway, or it ended more than 7 days ago.");
			return;
		}
		if (!(await CanManageGiveaway(interaction, giveaway))) return;
		if (IsActive(giveaway)) {
			await interaction.editReply("That giveaway is still running, use `Giveaway: End` to end it first.");
			return;
		}

		try {
			const winners = await RerollGiveaway(interaction.client, giveaway, 1);
			await interaction.editReply(winners.length > 0 ? "New winner drawn and announced." : "Nobody else can win, there are no more valid entries.");
		} catch (error) {
			console.error("Could not reroll a giveaway:", error);
			await interaction.editReply(`I couldn't reroll the giveaway: ${ExplainError(error)}`);
		}
	},
};

export default contextMenu;
