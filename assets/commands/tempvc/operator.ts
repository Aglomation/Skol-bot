import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { GetTempOwner, IsOwnerOrOperator } from "../../../features/tempVoice.js";
import { Fail, OkUnless } from "../../../utils/embeds.js";
import { Attempt } from "../../../utils/errorText.js";
import { UserOption } from "../../../utils/options.js";
import { GetOtherMember, StartTempCommand, WithChannelOption } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	WithChannelOption(
		subcommand
			.setName("operator")
			.setDescription("Add or remove an operator of your temporary voice channel")
			.addUserOption(UserOption("The user to add or remove as operator")),
	);

export default async function command(interaction: GuildCommandInteraction) {
	const channel = await StartTempCommand(interaction);
	if (!channel) return;

	const member = await GetOtherMember(interaction);
	if (!member) return;
	const user = member.user;

	const owner = GetTempOwner(channel.id);
	const caller = interaction.member;
	if (owner && owner !== interaction.user.id && !caller.permissions.has(PermissionFlagsBits.MoveMembers)) {
		await interaction.editReply(Fail("Only the owner can change who is an operator."));
		return;
	}

	if (user.id === owner) {
		await interaction.editReply(Fail("You can't change the owner's operator status."));
		return;
	}
	if (member.permissions.has(PermissionFlagsBits.MoveMembers)) {
		await interaction.editReply(Fail("You can't change a moderator's operator status."));
		return;
	}

	if (channel.permissionOverwrites.cache.get(user.id)?.deny.has(PermissionFlagsBits.Connect)) {
		await interaction.editReply(Fail("They're blocked from the channel, use `/tempvc invite` first."));
		return;
	}

	const isOperator = IsOwnerOrOperator(channel, user.id);
	const permissions = { Connect: true, Speak: true, MoveMembers: isOperator ? null : true };
	const problem = await Attempt("change the operator", channel.permissionOverwrites.edit(user.id, permissions));
	await interaction.editReply(OkUnless(problem, `<@${user.id}> is ${isOperator ? "no longer" : "now"} an operator in <#${channel.id}>.`));
}
