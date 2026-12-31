import type { SlashCommandSubcommandBuilder } from "discord.js";
import { LimitChannel, MAX_VOICE_USERS } from "../../../features/tempVoice.js";
import { OkUnless } from "../../../utils/embeds.js";
import { StartTempCommand, WithChannelOption } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	WithChannelOption(
		subcommand
			.setName("limit")
			.setDescription("Change how many users can be in your temporary voice channel")
			.addIntegerOption((option) =>
				option
					.setName("users")
					.setDescription("The user limit, 0 is unlimited")
					.setMinValue(0)
					.setMaxValue(MAX_VOICE_USERS)
					.setRequired(true),
			),
	);

export default async function command(interaction: GuildCommandInteraction) {
	const channel = await StartTempCommand(interaction);
	if (!channel) return;

	const users = interaction.options.getInteger("users", true);
	const problem = await LimitChannel(channel, users);
	await interaction.editReply(OkUnless(problem, `Limit set to **${users === 0 ? "unlimited" : users}** in <#${channel.id}>.`));
}
