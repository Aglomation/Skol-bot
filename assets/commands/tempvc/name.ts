import type { SlashCommandSubcommandBuilder } from "discord.js";
import { BLOCKED_WORD_TEXT, FindBlockedWord } from "../../../features/automod.js";
import { OkUnless } from "../../../utils/embeds.js";
import { RenameChannel } from "../../../utils/renameLimit.js";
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
	const problem = (await FindBlockedWord(channel.guild.id, name)) ? BLOCKED_WORD_TEXT : await RenameChannel(channel, name);
	await interaction.editReply(OkUnless(problem, `Renamed to **${name}**.`));
}
