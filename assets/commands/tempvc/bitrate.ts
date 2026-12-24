import type { SlashCommandSubcommandBuilder } from "discord.js";
import { Fail, OkUnless } from "../../../utils/embeds.js";
import { Attempt } from "../../../utils/errorText.js";
import { StartTempCommand, WithChannelOption } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	WithChannelOption(
		subcommand
			.setName("bitrate")
			.setDescription("Change the audio quality of your temporary voice channel")
			.addIntegerOption((option) =>
				option
					.setName("quality")
					.setDescription("The bitrate, server boosts set the limit")
					.setRequired(true)
					.addChoices(
						{ name: "8000 bps (Very Low)", value: 8000 },
						{ name: "32000 bps", value: 32000 },
						{ name: "64000 bps (Normal)", value: 64000 },
						{ name: "96000 bps", value: 96000 },
						{ name: "128000 bps (High)", value: 128000 },
						{ name: "256000 bps (Ultra)", value: 256000 },
						{ name: "384000 bps (Placebo)", value: 384000 },
					),
			),
	);

export default async function command(interaction: GuildCommandInteraction) {
	const channel = await StartTempCommand(interaction);
	if (!channel) return;

	const bitrate = interaction.options.getInteger("quality", true);
	const maxBitrate = interaction.guild.maximumBitrate;
	if (bitrate > maxBitrate) {
		await interaction.editReply(Fail(`Max bitrate here is **${maxBitrate / 1000} kbps**.`));
		return;
	}

	const problem = await Attempt("change the bitrate", channel.setBitrate(bitrate));
	await interaction.editReply(OkUnless(problem, `Bitrate set to **${bitrate / 1000} kbps** in <#${channel.id}>.`));
}
