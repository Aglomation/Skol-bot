import type { ChatInputCommandInteraction, GuildMember, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { GetTempOwner } from "../../../features/tempVoice.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { GetOtherMember, GetTempChannel, IsOperator, WithChannelOption } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	WithChannelOption(
		subcommand
			.setName("operator")
			.setDescription("Make someone an operator of your temporary voice channel, or remove them again")
			.addUserOption((option) =>
				option
					.setName("user")
					.setDescription("The user to add or remove as operator")
					.setRequired(true),
			),
	);

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const channel = await GetTempChannel(interaction);
	if (!channel) return;

	const member = await GetOtherMember(interaction);
	if (!member) return;
	const user = member.user;

	// operators can kick and move people, so only the owner picks them (or a moderator)
	const owner = GetTempOwner(channel.id);
	const caller = interaction.member as GuildMember;
	if (owner && owner !== interaction.user.id && !caller.permissions.has(PermissionFlagsBits.MoveMembers)) {
		await interaction.editReply(Fail("Only the owner can change who is an operator."));
		return;
	}

	// an operator could otherwise take the channel from the person who made it
	if (user.id === owner) {
		await interaction.editReply(Fail("You can't change the owner's operator status."));
		return;
	}
	if (member.permissions.has(PermissionFlagsBits.MoveMembers)) {
		await interaction.editReply(Fail("You can't change a moderator's operator status."));
		return;
	}

	try {
		// operator = can move members in the channel, using it again takes it away
		const isOperator = IsOperator(channel, user.id);

		await channel.permissionOverwrites.edit(user.id, {
			Connect: true,
			Speak: true,
			MoveMembers: isOperator ? null : true,
		});

		await interaction.editReply(
			isOperator
				? Ok(`🛡️ <@${user.id}> is no longer an operator in <#${channel.id}>`)
				: Ok(`🛡️ <@${user.id}> is now an operator in <#${channel.id}>`),
		);
	} catch (error) {
		console.error("Failed to update temporary channel operator:", error);
		await interaction.editReply(Fail(`Couldn't change it: ${ExplainError(error)}`));
	}
}
