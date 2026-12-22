import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { SendLog } from "../../../utils/logChannel.js";
import { BotPermissionProblem, HasPermission } from "../../../utils/permissions.js";
import { BULK_DELETE_LIMIT_MS, FetchRecentMessages } from "../../../utils/purgeMessages.js";
import { Plural } from "../../../utils/format.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("purge")
		.setDescription("Delete the latest messages in this channel")
		.addIntegerOption((option) =>
			option.setName("count").setDescription("How many messages to delete (1-100)").setMinValue(1).setMaxValue(100).setRequired(true),
		)
		.addUserOption((option) => option.setName("user").setDescription("Only delete messages from this user"));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	if (!(await HasPermission(interaction, PermissionFlagsBits.ManageMessages))) return;

	const channel = interaction.channel;
	if (!channel?.isTextBased() || channel.isDMBased()) {
		await interaction.editReply(Fail("Run this in a server text channel."));
		return;
	}
	const problem = BotPermissionProblem(channel, [PermissionFlagsBits.ManageMessages, PermissionFlagsBits.ReadMessageHistory]);
	if (problem) {
		await interaction.editReply(Fail(problem));
		return;
	}

	const count = interaction.options.getInteger("count", true);
	const user = interaction.options.getUser("user");

	try {
		// the newest first, straight from discord (the cache only has what came in since the bot started), pinned ones are left alone
		const messages = await FetchRecentMessages(
			channel,
			(message) => !message.pinned && (!user || message.author.id === user.id),
			count,
			Date.now() - BULK_DELETE_LIMIT_MS,
		);

		if (messages.length === 0) {
			await interaction.editReply(Warn("Nothing to delete.\n-# Pinned messages and ones older than 14 days are skipped."));
			return;
		}

		const deleted = await channel.bulkDelete(messages.map((message) => message.id), true);
		const from = user ? ` from <@${user.id}>` : "";

		await interaction.editReply(Ok(`Deleted **${Plural(deleted.size, "message")}**${from}.`));
		await SendLog(interaction.client, interaction.guild.id, `<@${interaction.user.id}> deleted ${Plural(deleted.size, "message")}${from} in <#${channel.id}>.`);
	} catch (error) {
		await interaction.editReply(Fail(`Couldn't delete the messages: ${ExplainError(error)}`));
	}
}
