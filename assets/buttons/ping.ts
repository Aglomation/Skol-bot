import type { ButtonInteraction } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { COLORS, Fail, Ok, Warn } from "../../utils/embeds.js";

// the same person can ping the same staff in the same thread once per this long
const COOLDOWN_MS = 10 * 60 * 1000;
const lastPing = new Map<string, number>();

// a role with more people than this is too many to ping
const MAX_ROLE_MEMBERS = 30;

// a discord id, so a changed custom id can't put anything else in the ping
const ID_PATTERN = /^\d{15,25}$/;

const button: Button = {
	data: {
		customId: "ping",
	},
	async execute(interaction: ButtonInteraction) {
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		// "&123" is a role, "123" is a user
		const target = interaction.customId.split(":")[1] ?? "";
		const isRole = target.startsWith("&");
		const id = isRole ? target.slice(1) : target;

		if (!ID_PATTERN.test(id)) {
			await interaction.editReply(Fail("This button is broken, ask an admin to post it again."));
			return;
		}

		if (isRole) {
			const role = interaction.guild?.roles.cache.get(id);
			if (!role || role.members.size > MAX_ROLE_MEMBERS) {
				await interaction.editReply(Fail("I can't ping that role, contact an administrator."));
				return;
			}
		}

		const channel = interaction.channel;
		const me = interaction.guild?.members.me;
		if (!channel?.isSendable() || channel.isDMBased() || !me) {
			await interaction.editReply(Fail("I can't send messages here."));
			return;
		}
		const sendPermission = channel.isThread() ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages;
		if (!channel.permissionsFor(me)?.has(sendPermission)) {
			await interaction.editReply(Fail("I can't send messages here."));
			return;
		}

		const key = `${channel.id}:${interaction.user.id}:${target}`;
		const last = lastPing.get(key) ?? 0;
		if (Date.now() - last < COOLDOWN_MS) {
			await interaction.editReply(Warn(`Already pinged, you can ping again <t:${Math.ceil((last + COOLDOWN_MS) / 1000)}:R>.`));
			return;
		}

		for (const [oldKey, time] of lastPing) {
			if (Date.now() - time >= COOLDOWN_MS) lastPing.delete(oldKey);
		}
		lastPing.set(key, Date.now());

		const mention = isRole ? `<@&${id}>` : `<@${id}>`;
		await channel.send({
			content: mention,
			embeds: [{ color: COLORS.info, description: `🔔 <@${interaction.user.id}> needs help.` }],
			// only the one that was asked for, nothing else in the message can ping
			allowedMentions: isRole ? { roles: [id] } : { users: [id] },
		});

		await interaction.editReply(Ok("Staff pinged."));
	},
};

export default button;
