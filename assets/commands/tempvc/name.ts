import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { NoteRename, RenameBlockedUntil } from "../../../utils/renameLimit.js";
import { GetTempChannel, WithChannelOption } from "./shared.js";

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

export default async function command(
	interaction: ChatInputCommandInteraction,
) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const channel = await GetTempChannel(interaction);
	if (!channel) return;

	const name = interaction.options.getString("name", true);
	if (channel.name === name) {
		await interaction.editReply(Warn("It already has that name."));
		return;
	}
	const blockedUntil = RenameBlockedUntil(channel.id);
	if (blockedUntil) {
		await interaction.editReply(Warn(`Discord only allows 2 renames every 10 minutes, try again ${blockedUntil}.`));
		return;
	}

	try {
		await channel.setName(name);
		NoteRename(channel.id);
		await interaction.editReply(Ok(`✏️ Renamed to **${name}**`));
	} catch (error) {
		await interaction.editReply(Fail(`Couldn't rename it: ${ExplainError(error)}`));
	}
}
