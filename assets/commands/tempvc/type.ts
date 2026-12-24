import type { SlashCommandSubcommandBuilder } from "discord.js";
import { OkUnless } from "../../../utils/embeds.js";
import { Attempt } from "../../../utils/errorText.js";
import { StartTempCommand, WithChannelOption } from "./shared.js";

// discord.js has no name for this channel flag yet
const SPOILER_FLAG = 1 << 21;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	WithChannelOption(
		subcommand
			.setName("type")
			.setDescription("Mark your temporary voice channel as normal or spoiler")
			.addStringOption((option) =>
				option
					.setName("type")
					.setDescription("The type of the channel")
					.setRequired(true)
					.addChoices(
						{ name: "Normal", value: "normal" },
						{ name: "Spoiler", value: "spoiler" },
					),
			),
	);

export default async function command(interaction: GuildCommandInteraction) {
	const channel = await StartTempCommand(interaction);
	if (!channel) return;

	const type = interaction.options.getString("type", true);
	const problem = await Attempt("change the type", channel.edit({ nsfw: false, flags: type === "spoiler" ? SPOILER_FLAG : 0 }));
	await interaction.editReply(OkUnless(problem, `Type set to **${type}** in <#${channel.id}>.`));
}
