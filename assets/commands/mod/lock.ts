import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, PermissionFlagsBits } from "discord.js";
import { LockChannel } from "../../../features/channelLock.js";
import { PickedTextChannel, TextChannelOption } from "../../../utils/channels.js";
import { DAY_MS, FormatDuration, MINUTE_MS, ParseDuration } from "../../../utils/duration.js";
import { COLORS, Fail, Ok } from "../../../utils/embeds.js";
import { DiscordTime } from "../../../utils/format.js";
import { LogAction } from "../../../utils/logChannel.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";

const MAX_LOCK_MS = 30 * DAY_MS;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("lock")
		.setDescription("Only let staff write in a channel")
		.addStringOption((option) => option.setName("reason").setDescription("Shown in the channel").setMaxLength(300))
		.addStringOption((option) => option.setName("duration").setDescription("Opens again by itself after this, like 30m or 2h. Empty: until /mod unlock").setMaxLength(30))
		.addChannelOption(TextChannelOption);

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.ManageChannels))) return;

	const channel = PickedTextChannel(interaction);
	if (!channel) {
		await interaction.editReply(Fail("Only text and announcement channels can be locked."));
		return;
	}

	const durationText = interaction.options.getString("duration");
	const durationMs = durationText ? ParseDuration(durationText, { min: MINUTE_MS, max: MAX_LOCK_MS }) : null;
	if (durationText && durationMs === null) {
		await interaction.editReply(Fail("Pick a duration between 1 minute and 30 days, like `30m` or `2h`. Leave it empty to lock it until `/mod unlock`."));
		return;
	}
	const until = durationMs ? Date.now() + durationMs : null;

	const problem = await LockChannel(channel, interaction.user, until);
	if (problem) {
		await interaction.editReply(Fail(problem));
		return;
	}

	const reason = interaction.options.getString("reason");
	const notice = new EmbedBuilder()
		.setColor(COLORS.warning)
		.setTitle("🔒 Channel locked")
		.setDescription(`${reason ?? "Only the staff can write here for now."}${until ? `\n-# Opens again ${DiscordTime(until, "R")}` : ""}`);
	await channel.send({ embeds: [notice] }).catch(() => null);

	const opens = until ? `It opens again ${DiscordTime(until, "R")}, or with \`/mod unlock\`.` : "`/mod unlock` opens it again.";
	await interaction.editReply(Ok(`<#${channel.id}> is locked. ${opens}`));
	await LogAction(interaction, `locked <#${channel.id}>${durationMs ? ` for ${FormatDuration(durationMs)}` : ""}${reason ? `: ${reason}` : "."}`);
}
