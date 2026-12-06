import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { SendLog } from "../../../utils/logChannel.js";
import { HasPermission } from "../../../utils/permissions.js";
import { BULK_DELETE_LIMIT_MS, FetchRecentMessages } from "../../../utils/purgeMessages.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("purge")
		.setDescription("Deletes the latest messages in this channel")
		.addIntegerOption((option) =>
			option.setName("count").setDescription("How many messages to delete (1-100)").setMinValue(1).setMaxValue(100).setRequired(true),
		)
		.addUserOption((option) => option.setName("user").setDescription("Only delete messages from this user"));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	if (!(await HasPermission(interaction, PermissionFlagsBits.ManageMessages))) return;

	const channel = interaction.channel;
	const botMember = interaction.guild.members.me;
	if (!channel?.isTextBased() || channel.isDMBased() || !botMember || !channel.permissionsFor(botMember).has([PermissionFlagsBits.ManageMessages, PermissionFlagsBits.ReadMessageHistory])) {
		await interaction.editReply(Fail("I need **Manage Messages** and **Read Message History** in this channel."));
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
			await interaction.editReply(Warn("No messages to delete (pinned and 14+ day old ones are skipped)."));
			return;
		}

		const deleted = await channel.bulkDelete(messages.map((message) => message.id), true);
		const from = user ? ` from <@${user.id}>` : "";

		await interaction.editReply(Ok(`Deleted **${deleted.size}** message${deleted.size === 1 ? "" : "s"}${from}.`));
		await SendLog(interaction.client, interaction.guild.id, `<@${interaction.user.id}> deleted ${deleted.size} message${deleted.size === 1 ? "" : "s"}${from} in <#${channel.id}>.`);
	} catch (error) {
		await interaction.editReply(Fail(`Couldn't delete the messages: ${ExplainError(error)}`));
	}
}
