import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { GetUsableChannel } from "../../../utils/channels.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { CouldNot } from "../../../utils/errorText.js";
import { Plural } from "../../../utils/format.js";
import { LogAction } from "../../../utils/logChannel.js";
import { FetchRecentMessages, MAX_BULK_DELETE_AGE_MS } from "../../../utils/purgeMessages.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("purge")
		.setDescription("Delete the latest messages in this channel")
		.addIntegerOption((option) =>
			option.setName("count").setDescription("How many messages to delete (1-100)").setMinValue(1).setMaxValue(100).setRequired(true),
		)
		.addUserOption((option) => option.setName("user").setDescription("Only delete messages from this user"));

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.ManageMessages))) return;

	const channel = await GetUsableChannel(interaction, [PermissionFlagsBits.ManageMessages, PermissionFlagsBits.ReadMessageHistory]);
	if (!channel) return;

	const count = interaction.options.getInteger("count", true);
	const user = interaction.options.getUser("user");

	try {
		const messages = await FetchRecentMessages(channel, {
			filter: (message) => !message.pinned && (!user || message.author.id === user.id),
			stop: count,
			since: Date.now() - MAX_BULK_DELETE_AGE_MS,
		});

		if (messages.length === 0) {
			await interaction.editReply(Warn("Nothing to delete.\n-# Pinned messages and ones older than 14 days are skipped."));
			return;
		}

		const deleted = await channel.bulkDelete(messages.map((message) => message.id), true);
		const from = user ? ` from <@${user.id}>` : "";

		await interaction.editReply(Ok(`Deleted **${Plural(deleted.size, "message")}**${from}.`));
		await LogAction(interaction, `deleted ${Plural(deleted.size, "message")}${from} in <#${channel.id}>.`);
	} catch (error) {
		await interaction.editReply(Fail(CouldNot("delete the messages", error)));
	}
}
