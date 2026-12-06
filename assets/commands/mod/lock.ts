import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { ChannelType, EmbedBuilder, MessageFlags, PermissionFlagsBits } from "discord.js";
import type { LockableChannel } from "../../../features/channelLock.js";
import { LockChannel } from "../../../features/channelLock.js";
import { GetFullServerConfig } from "../../../utils/configManager.js";
import { FormatDuration, ParseDuration } from "../../../utils/duration.js";
import { COLORS, Fail, Ok } from "../../../utils/embeds.js";
import { DiscordTime } from "../../../utils/format.js";
import { SendLog } from "../../../utils/logChannel.js";
import { HasPermission } from "../../../utils/permissions.js";

// a lock longer than this is a typo, leave the duration out to keep it locked until /mod unlock
const MAX_LOCK_MS = 30 * 24 * 60 * 60 * 1000;
const MIN_LOCK_MS = 60 * 1000;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("lock")
		.setDescription("Stops everyone except the staff from writing in a channel")
		.addStringOption((option) => option.setName("reason").setDescription("Shown in the channel").setMaxLength(300))
		.addStringOption((option) => option.setName("duration").setDescription("Opens again by itself after this, like 30m or 2h. Empty: until /mod unlock").setMaxLength(30))
		.addChannelOption((option) =>
			option.setName("channel").setDescription("The channel, default is this one").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	if (!(await HasPermission(interaction, PermissionFlagsBits.ManageChannels))) return;

	const picked = interaction.options.getChannel("channel");
	const channel = interaction.guild.channels.cache.get(picked?.id ?? interaction.channelId);
	if (channel?.type !== ChannelType.GuildText && channel?.type !== ChannelType.GuildAnnouncement) {
		await interaction.editReply(Fail("Only text and announcement channels can be locked."));
		return;
	}

	const durationText = interaction.options.getString("duration");
	const durationMs = durationText ? ParseDuration(durationText) : null;
	if (durationText && (durationMs === null || !Number.isFinite(durationMs) || durationMs < MIN_LOCK_MS || durationMs > MAX_LOCK_MS)) {
		await interaction.editReply(Fail("Pick a duration between 1 minute and 30 days, like `30m` or `2h`. Leave it empty to lock it until `/mod unlock`."));
		return;
	}
	const until = durationMs ? Date.now() + durationMs : null;

	const config = await GetFullServerConfig(interaction.guild.id);
	const staffRoleIds = [config?.modRoleId, config?.adminRoleId].filter((id): id is string => !!id);

	const problem = await LockChannel(channel as LockableChannel, interaction.user, staffRoleIds, until);
	if (problem) {
		await interaction.editReply(Fail(problem));
		return;
	}

	const reason = interaction.options.getString("reason");
	const notice = new EmbedBuilder()
		.setColor(COLORS.warning)
		.setTitle("🔒 Channel locked")
		.setDescription(`${reason ?? "Only the staff can write here for now."}${until ? `\n-# Opens again ${DiscordTime(until, "R")}` : ""}`);
	await channel.send({ embeds: [notice], allowedMentions: { parse: [] } }).catch(() => null);

	const opens = until ? `It opens again ${DiscordTime(until, "R")}, or with \`/mod unlock\`.` : "`/mod unlock` opens it again.";
	await interaction.editReply(Ok(`🔒 <#${channel.id}> is locked. ${opens}`));
	await SendLog(
		interaction.client,
		interaction.guild.id,
		`<@${interaction.user.id}> locked <#${channel.id}>${durationMs ? ` for ${FormatDuration(durationMs)}` : ""}${reason ? `: ${reason}` : "."}`,
	);
}
