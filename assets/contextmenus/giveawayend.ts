import type { MessageContextMenuCommandInteraction } from "discord.js";
import { ApplicationCommandType, ContextMenuCommandBuilder, InteractionContextType, MessageFlags } from "discord.js";
import { CanManageGiveaway, FindGiveaway, FinishGiveaway, IsActive } from "../../features/giveaway.js";
import { Fail, Info, Ok, Warn } from "../../utils/embeds.js";
import { ExplainError } from "../../utils/errorText.js";
import { Plural } from "../../utils/format.js";

// the Apps menu of a giveaway message, the same as /giveaway end
const contextMenu: ContextMenu = {
	data: new ContextMenuCommandBuilder().setName("Giveaway: End").setType(ApplicationCommandType.Message).setContexts(InteractionContextType.Guild),

	async execute(interaction: MessageContextMenuCommandInteraction) {
		if (!interaction.guild) return;
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		const giveaway = await FindGiveaway(interaction.guild.id, interaction.targetId);
		if (!giveaway) {
			await interaction.editReply(Fail("That message isn't a giveaway, or it ended more than 7 days ago."));
			return;
		}
		if (!IsActive(giveaway)) {
			await interaction.editReply(Warn("That giveaway has already ended.\n-# Use **Giveaway: Reroll** to draw a new winner."));
			return;
		}
		if (!(await CanManageGiveaway(interaction, giveaway, "end"))) return;

		try {
			const winners = await FinishGiveaway(interaction.client, giveaway);
			if (winners === null) {
				await interaction.editReply(Info("That giveaway is already ending."));
				return;
			}

			await interaction.editReply(
				winners.length > 0
					? Ok(`Giveaway ended, ${Plural(winners.length, "winner")} drawn.`)
					: Warn("Giveaway ended with no valid entries."),
			);
		} catch (error) {
			console.error("Could not end a giveaway:", error);
			await interaction.editReply(Fail(`Couldn't end the giveaway: ${ExplainError(error)}`));
		}
	},
};

export default contextMenu;
