import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { GetTempOwner, SetTempOwner } from "../../../features/tempVoice.js";
import { Fail, Notice, Ok, Warn } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { GetTempChannel, WithChannelOption } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	WithChannelOption(
		subcommand
			.setName("transfer")
			.setDescription("Give your temporary voice channel to someone who is in it")
			.addUserOption((option) => option.setName("user").setDescription("The new owner").setRequired(true)),
	);

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const channel = await GetTempChannel(interaction);
	if (!channel) return;

	const user = interaction.options.getUser("user", true);
	if (user.bot || user.id === interaction.user.id) {
		await interaction.editReply(Fail(user.bot ? "A bot can't own a channel." : "Pick someone else, not yourself."));
		return;
	}

	const owner = GetTempOwner(channel.id);
	if (owner && owner !== interaction.user.id) {
		await interaction.editReply(Fail("Only the owner can give the channel away."));
		return;
	}
	if (!channel.members.has(user.id)) {
		await interaction.editReply(Warn("They have to be in the channel."));
		return;
	}

	try {
		await channel.permissionOverwrites.edit(user.id, {
			ViewChannel: true,
			Connect: true,
			Speak: true,
			MoveMembers: true,
		});
		await channel.permissionOverwrites.edit(interaction.user.id, { MoveMembers: null });
		SetTempOwner(channel.id, user.id);

		await interaction.editReply(Ok(`👑 <#${channel.id}> now belongs to <@${user.id}>`));
		await channel
			.send({ content: `<@${user.id}>`, embeds: [Notice("info", "👑 You now own this channel.")], allowedMentions: { users: [user.id] } })
			.catch(() => null);
	} catch (error) {
		await interaction.editReply(Fail(`Couldn't transfer the channel: ${ExplainError(error)}`));
	}
}
