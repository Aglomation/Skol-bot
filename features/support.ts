import type { ThreadChannel } from "discord.js";
import { ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import { Row } from "../utils/components.js";
import { GetServerConfig } from "../utils/configManager.js";
import { COLORS } from "../utils/embeds.js";
import { SafeError } from "../utils/errorText.js";

export const PING_BUTTON_ID = "ping";

const PingButton = (target: string, label: string, style: ButtonStyle) => new ButtonBuilder().setCustomId(`${PING_BUTTON_ID}:${target}`).setLabel(label).setStyle(style);

export async function SendSupportMessage(thread: ThreadChannel): Promise<void> {
	const embed = new EmbedBuilder()
		.setTitle("Support")
		.setDescription(
			"Describe your problem and staff will be with you soon.\nUrgent? Ping them below.\n" +
				"-# Verification issues: ping an administrator or the owner, not a moderator.",
		)
		.setColor(COLORS.info);

	const modRoleId = await GetServerConfig(thread.guildId, "modRoleId");
	const adminRoleId = await GetServerConfig(thread.guildId, "adminRoleId");
	const buttons = [
		...(modRoleId ? [PingButton(`&${modRoleId}`, "Moderator", ButtonStyle.Primary)] : []),
		...(adminRoleId ? [PingButton(`&${adminRoleId}`, "Administrator", ButtonStyle.Secondary)] : []),
		PingButton(thread.guild.ownerId, "Owner", ButtonStyle.Danger),
	];

	await thread
		.send({ embeds: [embed], components: [Row(...buttons)] })
		.catch((error) => console.error("Could not send the support thread message:", SafeError(error)));
}
