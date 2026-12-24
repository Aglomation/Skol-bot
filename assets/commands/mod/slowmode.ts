import type { SlashCommandSubcommandBuilder } from "discord.js";
import { ChannelType, PermissionFlagsBits } from "discord.js";
import { Fail, OkUnless } from "../../../utils/embeds.js";
import { Attempt } from "../../../utils/errorText.js";
import { LogAction } from "../../../utils/logChannel.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";

const MAX_SECONDS = 6 * 60 * 60;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("slowmode")
		.setDescription("Set how often people can write in a channel")
		.addIntegerOption((option) =>
			option
				.setName("seconds")
				.setDescription("Seconds between messages, 0 turns it off")
				.setMinValue(0)
				.setMaxValue(MAX_SECONDS)
				.setRequired(true),
		)
		.addChannelOption((option) =>
			option
				.setName("channel")
				.setDescription("The channel, default is this one")
				.addChannelTypes(ChannelType.GuildText, ChannelType.PublicThread, ChannelType.PrivateThread),
		);

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.ManageChannels))) return;

	const seconds = interaction.options.getInteger("seconds", true);
	const picked = interaction.options.getChannel("channel");
	const channel = picked ? interaction.guild.channels.cache.get(picked.id) : interaction.channel;

	if (!channel || !("setRateLimitPerUser" in channel)) {
		await interaction.editReply(Fail("Slowmode only works in text channels and threads."));
		return;
	}

	const problem = await Attempt("change the slowmode", channel.setRateLimitPerUser(seconds, `Set by ${interaction.user.username}`));
	await interaction.editReply(OkUnless(problem, `Slowmode in <#${channel.id}> is **${seconds === 0 ? "off" : `${seconds}s`}**.`));
	if (!problem) await LogAction(interaction, `${seconds === 0 ? "turned off" : `set ${seconds}s`} slowmode in <#${channel.id}>.`);
}
