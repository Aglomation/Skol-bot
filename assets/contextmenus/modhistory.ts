import type { UserContextMenuCommandInteraction } from "discord.js";
import { ApplicationCommandType, ContextMenuCommandBuilder, InteractionContextType, PermissionFlagsBits } from "discord.js";
import { ShowHistory } from "../../features/modHistory.js";
import { StartStaffCommand } from "../../utils/subcommands.js";

const contextMenu: ContextMenu = {
	data: new ContextMenuCommandBuilder()
		.setName("Moderation history")
		.setType(ApplicationCommandType.User)
		.setContexts(InteractionContextType.Guild)
		.setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

	async execute(interaction: UserContextMenuCommandInteraction<"cached">) {
		if (!(await StartStaffCommand(interaction, PermissionFlagsBits.ModerateMembers))) return;
		await ShowHistory(interaction, interaction.targetUser);
	},
};

export default contextMenu;
