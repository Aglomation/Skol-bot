import type { SlashCommandSubcommandBuilder } from "discord.js";
import { ChangeTempOwner, GetTempOwner } from "../../../features/tempVoice.js";
import { Fail, OkUnless, Warn } from "../../../utils/embeds.js";
import { Attempt } from "../../../utils/errorText.js";
import { UserOption } from "../../../utils/options.js";
import { StartTempCommand, WithChannelOption } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	WithChannelOption(
		subcommand
			.setName("transfer")
			.setDescription("Give your temporary voice channel to someone who is in it")
			.addUserOption(UserOption("The new owner")),
	);

export default async function command(interaction: GuildCommandInteraction) {
	const channel = await StartTempCommand(interaction);
	if (!channel) return;

	const user = interaction.options.getUser("user", true);
	if (user.bot || user.id === interaction.user.id) {
		await interaction.editReply(Fail(user.bot ? "A bot can't own a channel." : "Pick someone else, not yourself."));
		return;
	}

	const owner = await GetTempOwner(channel.id);
	if (owner && owner !== interaction.user.id) {
		await interaction.editReply(Fail("Only the owner can give the channel away."));
		return;
	}
	if (!channel.members.has(user.id)) {
		await interaction.editReply(Warn("They have to be in the channel."));
		return;
	}

	const problem = await Attempt("transfer the channel", ChangeTempOwner(channel, interaction.user.id, user.id));
	await interaction.editReply(OkUnless(problem, `<#${channel.id}> now belongs to <@${user.id}>.`));
}
