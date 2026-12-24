import type { SlashCommandSubcommandBuilder, VoiceChannel } from "discord.js";
import { OverwriteType, PermissionFlagsBits } from "discord.js";
import { GetViewerRole } from "../../../features/tempVoice.js";
import { OkUnless } from "../../../utils/embeds.js";
import { Attempt } from "../../../utils/errorText.js";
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

async function ChangeVisibility(channel: VoiceChannel, everyone: boolean): Promise<void> {
	if (!everyone) {
		const canJoin = channel.permissionOverwrites.cache.filter(({ type, allow }) => type === OverwriteType.Member && allow.has(PermissionFlagsBits.Connect));
		for (const { id } of canJoin.values()) await channel.permissionOverwrites.edit(id, { ViewChannel: true });
	}
	await channel.permissionOverwrites.edit(await GetViewerRole(channel.guild), { ViewChannel: everyone });
}

export default async function command(interaction: GuildCommandInteraction) {
	const channel = await StartTempCommand(interaction);
	if (!channel) return;

	const everyone = interaction.options.getString("who", true) === "everyone";
	const problem = await Attempt("change the visibility", ChangeVisibility(channel, everyone));
	await interaction.editReply(OkUnless(problem, `<#${channel.id}> is now ${everyone ? "visible to **everyone**" : "**join only**"}.`));
}
