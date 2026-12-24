import type { MessageContextMenuCommandInteraction } from "discord.js";
import { ApplicationCommandType, ContextMenuCommandBuilder, InteractionContextType } from "discord.js";
import reroll from "../commands/giveaway/reroll.js";

const contextMenu: ContextMenu = {
	data: new ContextMenuCommandBuilder().setName("Giveaway: Reroll").setType(ApplicationCommandType.Message).setContexts(InteractionContextType.Guild),

	execute: (interaction: MessageContextMenuCommandInteraction<"cached">) => reroll(interaction),
};

export default contextMenu;
