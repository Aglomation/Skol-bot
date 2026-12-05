import type { UserContextMenuCommandInteraction } from "discord.js";
import { ApplicationCommandType, ContextMenuCommandBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits } from "discord.js";
import { HasPermission } from "../../utils/permissions.js";
import { ShowHistory } from "../commands/moderation/shared.js";

// the Apps menu of a member, the same as /moderation history without the filters. Only the staff see it
const contextMenu: ContextMenu = {
	data: new ContextMenuCommandBuilder()
		.setName("Moderation history")
		.setType(ApplicationCommandType.User)
		.setContexts(InteractionContextType.Guild)
		.setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

	async execute(interaction: UserContextMenuCommandInteraction) {
		if (!interaction.guild) return;
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		if (!(await HasPermission(interaction, PermissionFlagsBits.ModerateMembers))) return;

		await ShowHistory(interaction, interaction.targetUser, interaction.guild.id);
	},
};

export default contextMenu;
