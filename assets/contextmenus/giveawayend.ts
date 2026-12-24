import type { MessageContextMenuCommandInteraction } from "discord.js";
import { ApplicationCommandType, ContextMenuCommandBuilder, InteractionContextType } from "discord.js";
import end from "../commands/giveaway/end.js";

const contextMenu: ContextMenu = {
	data: new ContextMenuCommandBuilder().setName("Giveaway: End").setType(ApplicationCommandType.Message).setContexts(InteractionContextType.Guild),

	execute: (interaction: MessageContextMenuCommandInteraction<"cached">) => end(interaction),
};

export default contextMenu;
