import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { GetTempOwner } from "../../../features/tempVoice.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { GetOtherMember, GetTempChannel, IsOperator, WithChannelOption } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	WithChannelOption(
		subcommand
			.setName("kick")
			.setDescription("Remove someone from your temporary voice channel")
			.addUserOption((option) => option.setName("user").setDescription("The user to remove").setRequired(true))
			.addBooleanOption((option) =>
				option.setName("block").setDescription("Also stop them from joining again, /tempvc invite undoes it"),
			),
	);

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const channel = await GetTempChannel(interaction);
	if (!channel) return;

	const block = interaction.options.getBoolean("block") ?? false;
	const member = await GetOtherMember(interaction);
	if (!member) return;
	const user = member.user;

	const owner = GetTempOwner(channel.id);

	if (user.id === owner) {
		await interaction.editReply(Fail("You can't remove the owner."));
		return;
	}
	if (member.permissions.has(PermissionFlagsBits.MoveMembers)) {
		await interaction.editReply(Fail("You can't remove a moderator."));
		return;
	}
	if (IsOperator(channel, user.id) && owner && owner !== interaction.user.id) {
		await interaction.editReply(Fail("Only the owner can remove an operator."));
		return;
	}

	const inChannel = channel.members.has(user.id);
	if (!inChannel && !block) {
		await interaction.editReply(Warn("They aren't in the channel."));
		return;
	}

	try {
		if (inChannel) await member.voice.disconnect(`Removed from the temporary channel by ${interaction.user.username}`);
		if (block) await channel.permissionOverwrites.edit(user.id, { Connect: false });

		await interaction.editReply(
			Ok(`👢 Removed <@${user.id}> from <#${channel.id}>${block ? " and blocked them" : ""}`),
		);
	} catch (error) {
		await interaction.editReply(Fail(`Couldn't remove them: ${ExplainError(error)}`));
	}
}
