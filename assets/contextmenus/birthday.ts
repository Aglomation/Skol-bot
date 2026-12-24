import type { UserContextMenuCommandInteraction } from "discord.js";
import { ApplicationCommandType, ContextMenuCommandBuilder, InteractionContextType } from "discord.js";
import { ShowBirthday } from "../../features/birthdays.js";

const contextMenu: ContextMenu = {
	data: new ContextMenuCommandBuilder()
		.setName("Birthday")
		.setType(ApplicationCommandType.User)
		.setContexts(InteractionContextType.Guild),

	execute: (interaction: UserContextMenuCommandInteraction<"cached">) => ShowBirthday(interaction, interaction.targetUser),
};

export default contextMenu;
