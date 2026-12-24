import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { GetTempOwner, IsOwnerOrOperator } from "../../../features/tempVoice.js";
import { Fail, OkUnless, Warn } from "../../../utils/embeds.js";
import { Attempt } from "../../../utils/errorText.js";
import { UserOption } from "../../../utils/options.js";
import { GetOtherMember, StartTempCommand, WithChannelOption } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	WithChannelOption(
		subcommand
			.setName("kick")
			.setDescription("Remove someone from your temporary voice channel")
			.addUserOption(UserOption("The user to remove"))
			.addBooleanOption((option) =>
				option.setName("block").setDescription("Also stop them from joining again, /tempvc invite undoes it"),
			),
	);

export default async function command(interaction: GuildCommandInteraction) {
	const channel = await StartTempCommand(interaction);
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
	if (IsOwnerOrOperator(channel, user.id) && owner && owner !== interaction.user.id) {
		await interaction.editReply(Fail("Only the owner can remove an operator."));
		return;
	}

	const inChannel = channel.members.has(user.id);
	if (!inChannel && !block) {
		await interaction.editReply(Warn("They aren't in the channel."));
		return;
	}

	const Remove = async () => {
		if (inChannel) await member.voice.disconnect(`Removed from the temporary channel by ${interaction.user.username}`);
		if (block) await channel.permissionOverwrites.edit(user.id, { Connect: false });
	};
	const problem = await Attempt("remove them", Remove());
	await interaction.editReply(OkUnless(problem, `Removed <@${user.id}> from <#${channel.id}>${block ? " and blocked them" : ""}.`));
}
