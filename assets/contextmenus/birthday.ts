import type { UserContextMenuCommandInteraction } from "discord.js";
import { ApplicationCommandType, ContextMenuCommandBuilder, InteractionContextType, MessageFlags } from "discord.js";
import { FormatBirthday } from "../../features/birthdays.js";
import { Info } from "../../utils/embeds.js";
import { GetDisplayName } from "../../utils/memberUtils.js";
import { GetProfile } from "../../utils/profileManager.js";

// the Apps menu of a member, the same as /birthday get
const contextMenu: ContextMenu = {
	data: new ContextMenuCommandBuilder()
		.setName("Birthday")
		.setType(ApplicationCommandType.User)
		.setContexts(InteractionContextType.Guild),

	async execute(interaction: UserContextMenuCommandInteraction) {
		if (!interaction.guild) return;
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		const profile = await GetProfile(interaction.targetId, interaction.guild.id);
		const birthday = profile?.birthday ?? null;

		// 0 is a real date (1970-01-01)
		if (birthday === null) {
			await interaction.editReply(Info("That user hasn't set their birthday yet."));
			return;
		}

		// the name is only found for members the bot has cached
		const name = GetDisplayName(interaction.guild, interaction.targetId) ?? interaction.targetUser.displayName;
		await interaction.editReply({ ...Info(`🎂 **${name}**'s birthday is ${FormatBirthday(birthday)}`), allowedMentions: { parse: [] } });
	},
};

export default contextMenu;
