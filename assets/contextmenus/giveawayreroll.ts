import type { MessageContextMenuCommandInteraction } from "discord.js";
import { ApplicationCommandType, ContextMenuCommandBuilder, InteractionContextType, MessageFlags } from "discord.js";
import { CanManageGiveaway, FindGiveaway, IsActive, RerollGiveaway } from "../../features/giveaway.js";
import { Fail, Ok, Warn } from "../../utils/embeds.js";
import { ExplainError } from "../../utils/errorText.js";

// the Apps menu of a giveaway message, the same as /giveaway reroll for one new winner (a menu has no options, use the command for more)
const contextMenu: ContextMenu = {
	data: new ContextMenuCommandBuilder().setName("Giveaway: Reroll").setType(ApplicationCommandType.Message).setContexts(InteractionContextType.Guild),

	async execute(interaction: MessageContextMenuCommandInteraction) {
		if (!interaction.guild) return;
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		const giveaway = await FindGiveaway(interaction.guild.id, interaction.targetId);
		if (!giveaway) {
			await interaction.editReply(Fail("That message isn't a giveaway, or it ended more than 7 days ago."));
			return;
		}
		if (!(await CanManageGiveaway(interaction, giveaway, "reroll"))) return;
		if (IsActive(giveaway)) {
			await interaction.editReply(Warn("That giveaway is still running.\n-# End it first with **Giveaway: End**."));
			return;
		}

		try {
			const winners = await RerollGiveaway(interaction.client, giveaway, 1);
			await interaction.editReply(winners.length > 0 ? Ok("New winner drawn and announced.") : Warn("Nobody else can win, there are no valid entries left."));
		} catch (error) {
			console.error("Could not reroll a giveaway:", error);
			await interaction.editReply(Fail(`Couldn't reroll the giveaway: ${ExplainError(error)}`));
		}
	},
};

export default contextMenu;
