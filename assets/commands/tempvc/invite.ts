import type { SlashCommandSubcommandBuilder } from "discord.js";
import { Fail, OkUnless } from "../../../utils/embeds.js";
import { Attempt } from "../../../utils/errorText.js";
import { UserOption } from "../../../utils/options.js";
import { StartTempCommand, WithChannelOption } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	WithChannelOption(
		subcommand
			.setName("invite")
			.setDescription("Let someone see and join your temporary voice channel")
			.addUserOption(UserOption("The user to invite")),
	);

export default async function command(interaction: GuildCommandInteraction) {
	const channel = await StartTempCommand(interaction);
	if (!channel) return;

	const user = interaction.options.getUser("user", true);
	if (user.bot) {
		await interaction.editReply(Fail("Bots can't be invited."));
		return;
	}

	const problem = await Attempt("invite them", channel.permissionOverwrites.edit(user.id, { ViewChannel: true, Connect: true, Speak: true }));
	await interaction.editReply(OkUnless(problem, `Invited <@${user.id}> to <#${channel.id}>.\n-# They can see and join it even with the whitelist on.`));
}
