import type { SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { EndPoll, FindPoll } from "../../../features/poll.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("end")
		.setDescription("End a poll now and show the results")
		.addStringOption((option) => option.setName("poll").setDescription("The poll to end").setAutocomplete(true).setRequired(true));

export default async function command(interaction: GuildCommandInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const messageId = interaction.options.getString("poll", true);
	const poll = await FindPoll(interaction.guild.id, messageId);
	if (!poll) {
		await interaction.editReply(Fail("Poll not found, pick one from the list."));
		return;
	}

	const member = interaction.member;
	const pollChannel = interaction.guild.channels.cache.get(poll.channelId);
	const canModerate = pollChannel?.permissionsFor(member).has(PermissionFlagsBits.ManageMessages) ?? member.permissions.has(PermissionFlagsBits.Administrator);
	if (poll.ownerId !== interaction.user.id && !canModerate) {
		await interaction.editReply(Fail("Only the poll's creator or staff can end it."));
		return;
	}

	const ended = await EndPoll(interaction.client, messageId);
	await interaction.editReply(ended ? Ok("Poll closed, the results are in.") : Warn("Couldn't update the poll message, I'll retry shortly."));
}
