import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { EndPoll, GetPoll } from "../../../features/poll.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("end")
		.setDescription("End a poll now and show the results")
		.addStringOption((option) => option.setName("poll").setDescription("The poll to end").setAutocomplete(true).setRequired(true));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const messageId = interaction.options.getString("poll", true);
	const poll = await GetPoll(messageId);
	if (!poll || poll.guildId !== interaction.guild.id) {
		await interaction.editReply(Fail("Poll not found, pick one from the list."));
		return;
	}
	if (poll.ownerId !== interaction.user.id && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
		await interaction.editReply(Fail("Only the poll's creator or staff can end it."));
		return;
	}

	const ended = await EndPoll(interaction.client, messageId);
	await interaction.editReply(ended ? Ok("Poll closed, the results are in.") : Warn("Couldn't update the poll message, I'll retry shortly."));
}
