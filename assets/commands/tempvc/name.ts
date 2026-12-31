import type { SlashCommandSubcommandBuilder } from "discord.js";
import { RenameTempChannel } from "../../../features/tempVoice.js";
import { OkUnless } from "../../../utils/embeds.js";
import { StartTempCommand, WithChannelOption } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	WithChannelOption(
		subcommand
			.setName("name")
			.setDescription("Change the name of your temporary voice channel")
			.addStringOption((option) =>
				option
					.setName("name")
					.setDescription("The new name")
					.setMinLength(1)
					.setMaxLength(100)
					.setRequired(true),
			),
	);

export default async function command(interaction: GuildCommandInteraction) {
	const channel = await StartTempCommand(interaction);
	if (!channel) return;

	const name = interaction.options.getString("name", true);
	const problem = await RenameTempChannel(channel, name);
	await interaction.editReply(OkUnless(problem, `Renamed to **${name}**.`));
}
