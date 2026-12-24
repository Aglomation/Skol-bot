import { PermissionFlagsBits } from "discord.js";
import { EditSticky, STICKY_BUTTON_ID } from "../../features/stickyEditor.js";
import { IsTextChannel } from "../../utils/channels.js";
import { Fail } from "../../utils/embeds.js";
import { Respond } from "../../utils/respond.js";

const button: Button = {
	data: { customId: STICKY_BUTTON_ID },

	async execute(interaction: GuildButtonInteraction) {
		const [, part, channelId] = interaction.customId.split(":");
		const channel = interaction.guild.channels.cache.get(channelId);

		if (!interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) await Respond(interaction, Fail("Only admins can change sticky messages."));
		else if (!IsTextChannel(channel)) await Respond(interaction, Fail("That channel is gone."));
		else if (part !== "text" && part !== "look") await Respond(interaction, Fail("Unknown button."));
		else await EditSticky(interaction, channel, part);
	},
};

export default button;
