import type { MessageContextMenuCommandInteraction } from "discord.js";
import { ApplicationCommandType, ContextMenuCommandBuilder, InteractionContextType } from "discord.js";
import entries from "../commands/giveaway/entries.js";

const contextMenu: ContextMenu = {
	data: new ContextMenuCommandBuilder().setName("Giveaway: Entries").setType(ApplicationCommandType.Message).setContexts(InteractionContextType.Guild),

	execute: (interaction: MessageContextMenuCommandInteraction<"cached">) => entries(interaction),
};

export default contextMenu;
