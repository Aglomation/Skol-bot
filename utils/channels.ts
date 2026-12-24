import type { Channel, Client, GuildTextBasedChannel, NewsChannel, RepliableInteraction, SlashCommandChannelOption, TextChannel } from "discord.js";
import { ChannelType } from "discord.js";
import { Fail } from "./embeds.js";
import { BotPermissionProblem, EMBED_PERMISSIONS } from "./permissions.js";
import { Respond } from "./respond.js";

export const IsTextChannel = (channel: Channel | null | undefined): channel is TextChannel | NewsChannel =>
	channel?.type === ChannelType.GuildText || channel?.type === ChannelType.GuildAnnouncement;

export const TEXT_CHANNEL_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement] as const;

export const TextChannelOption = (option: SlashCommandChannelOption) =>
	option.setName("channel").setDescription("The channel, default is this one").addChannelTypes(...TEXT_CHANNEL_TYPES);

export function PickedTextChannel(interaction: GuildCommandInteraction): TextChannel | NewsChannel | null {
	const channel = interaction.guild.channels.cache.get(interaction.options.getChannel("channel")?.id ?? interaction.channelId);
	return IsTextChannel(channel) ? channel : null;
}

export async function GetUsableChannel(interaction: RepliableInteraction<"cached">, needs: bigint[] = EMBED_PERMISSIONS): Promise<GuildTextBasedChannel | null> {
	const channel = interaction.channel;
	const problem = channel ? BotPermissionProblem(channel, needs) : "I can't see this channel.";
	if (!problem) return channel;

	await Respond(interaction, Fail(problem));
	return null;
}

// fetch and not cache.get, an archived thread isn't in the cache
export async function FetchMessageChannel(client: Client, channelId: string): Promise<GuildTextBasedChannel | null> {
	const channel = await client.channels.fetch(channelId);
	return channel?.isTextBased() && !channel.isDMBased() ? channel : null;
}
