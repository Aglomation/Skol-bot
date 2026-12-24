import { MessageFlags } from "discord.js";
import { PING_BUTTON_ID } from "../../features/support.js";
import { GetUsableChannel } from "../../utils/channels.js";
import { MINUTE_MS } from "../../utils/duration.js";
import { Fail, Notice, Ok, Warn } from "../../utils/embeds.js";
import { DiscordTime } from "../../utils/format.js";
import { RateLimit } from "../../utils/rateLimit.js";

const pings = RateLimit(10 * MINUTE_MS);

const MAX_ROLE_MEMBERS = 30;

// "&<role id>" or "<user id>"
const TARGET = /^(&?)(\d{15,25})$/;

const button: Button = {
	data: { customId: PING_BUTTON_ID },

	async execute(interaction: GuildButtonInteraction) {
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		const target = interaction.customId.split(":")[1] ?? "";
		const [, isRole, id] = target.match(TARGET) ?? [];
		if (!id) {
			await interaction.editReply(Fail("This button is broken, ask an admin to post it again."));
			return;
		}
		if (isRole && (interaction.guild.roles.cache.get(id)?.members.size ?? Infinity) > MAX_ROLE_MEMBERS) {
			await interaction.editReply(Fail("I can't ping that role, contact an administrator."));
			return;
		}

		const channel = await GetUsableChannel(interaction);
		if (!channel) return;

		const key = `${channel.id}:${interaction.user.id}:${target}`;
		const freeAt = pings.FreeAt(key);
		if (freeAt !== null) {
			await interaction.editReply(Warn(`Already pinged, you can ping again ${DiscordTime(freeAt, "R")}.`));
			return;
		}

		// noted before the send, so a double click can't ping twice
		pings.Use(key);
		try {
			await channel.send({
				content: `<@${target}>`,
				embeds: [Notice("info", `🔔 <@${interaction.user.id}> needs help.`)],
				allowedMentions: isRole ? { roles: [id] } : { users: [id] },
			});
		} catch (error) {
			pings.Forget(key);
			throw error;
		}

		await interaction.editReply(Ok("Staff pinged."));
	},
};

export default button;
