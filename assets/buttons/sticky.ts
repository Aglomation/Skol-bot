import type { ButtonInteraction, GuildTextBasedChannel } from "discord.js";
import { ChannelType, MessageFlags, PermissionFlagsBits } from "discord.js";
import type { EditorPart } from "../../features/stickyEditor.js";
import { EditSticky, STICKY_BUTTON_ID } from "../../features/stickyEditor.js";
import { Fail } from "../../utils/embeds.js";

// The buttons under the preview of /admin sticky set: sticky:text:<channel id> and sticky:look:<channel id>
const button: Button = {
	data: {
		customId: STICKY_BUTTON_ID,
	},
	async execute(interaction: ButtonInteraction) {
		const [, part, channelId] = interaction.customId.split(":");
		const channel = interaction.guild?.channels.cache.get(channelId);

		// only admins get the preview, but a button can't be trusted to only be pressed by them
		if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
			await interaction.reply({ ...Fail("Only admins can change sticky messages."), flags: MessageFlags.Ephemeral });
			return;
		}
		if (channel?.type !== ChannelType.GuildText && channel?.type !== ChannelType.GuildAnnouncement) {
			await interaction.reply({ ...Fail("That channel is gone."), flags: MessageFlags.Ephemeral });
			return;
		}
		if (part !== "text" && part !== "look") {
			await interaction.reply({ ...Fail("Unknown button."), flags: MessageFlags.Ephemeral });
			return;
		}

		await EditSticky(interaction, channel as GuildTextBasedChannel, part satisfies EditorPart);
	},
};

export default button;
