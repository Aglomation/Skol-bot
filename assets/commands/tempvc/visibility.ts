import type { SlashCommandSubcommandBuilder } from "discord.js";
import { ShowChannel } from "../../../features/tempVoice.js";
import { OkUnless } from "../../../utils/embeds.js";
import { StartTempCommand, WithChannelOption } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	WithChannelOption(
		subcommand
			.setName("visibility")
			.setDescription("Choose who can see your temporary voice channel")
			.addStringOption((option) =>
				option
					.setName("who")
					.setDescription("Who can see the channel")
					.setRequired(true)
					.addChoices(
						{ name: "Everyone", value: "everyone" },
						{ name: "Join Only", value: "join-only" },
					),
			),
	);

export default async function command(interaction: GuildCommandInteraction) {
	const channel = await StartTempCommand(interaction);
	if (!channel) return;

	const everyone = interaction.options.getString("who", true) === "everyone";
	const problem = await ShowChannel(channel, everyone);
	await interaction.editReply(OkUnless(problem, `<#${channel.id}> is now ${everyone ? "visible to **everyone**" : "**join only**"}.`));
}
