import type { ChatInputCommandInteraction, GuildTextBasedChannel } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { Fail } from "../../../../utils/embeds.js";
import { BotPermissionProblem } from "../../../../utils/permissions.js";

/**
 * The channel the command was used in, if the bot is allowed to post there, replies with why not if it isn't
 * Needs a deferred reply
 */
export async function GetPostChannel(interaction: ChatInputCommandInteraction): Promise<GuildTextBasedChannel | null> {
	const channel = interaction.channel;
	if (!channel?.isTextBased() || channel.isDMBased()) {
		await interaction.editReply(Fail("Run this in a server text channel."));
		return null;
	}

	const problem = BotPermissionProblem(channel, [PermissionFlagsBits.SendMessages]);
	if (problem) {
		await interaction.editReply(Fail(problem));
		return null;
	}

	return channel;
}
