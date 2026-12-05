import type {
	AutocompleteInteraction,
	ChatInputCommandInteraction,
	GuildBasedChannel,
	GuildMember,
	SlashCommandSubcommandBuilder,
	VoiceChannel,
} from "discord.js";
import { ChannelType, PermissionFlagsBits } from "discord.js";
import { GetServerConfig } from "../../../utils/configManager.js";
import { Fail, Warn } from "../../../utils/embeds.js";

/**
 * Adds the optional channel option, without it the voice channel you are in is used
 * Add it last, discord wants the required options first
 */
export function WithChannelOption(subcommand: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
	return subcommand.addStringOption((option) =>
		option
			.setName("channel")
			.setDescription("Your temporary voice channel (default: the one you are in)")
			.setRequired(false)
			.setAutocomplete(true),
	);
}

// the channel you join to get a temporary channel, and the category the temporary channels are made in
async function GetTempConfig(guildId: string) {
	return {
		mainChannelId: await GetServerConfig(guildId, "tempVcMainChannel"),
		categoryId: await GetServerConfig(guildId, "tempvcCategory"),
	};
}

// move members on the channel is what makes someone an owner or operator of it
function IsManagedTempChannel(
	channel: GuildBasedChannel,
	member: GuildMember,
	config: Awaited<ReturnType<typeof GetTempConfig>>,
): channel is VoiceChannel {
	return (
		channel.type === ChannelType.GuildVoice &&
		channel.id !== config.mainChannelId &&
		channel.parentId === config.categoryId &&
		!!channel.permissionsFor(member)?.has(PermissionFlagsBits.MoveMembers)
	);
}

/**
 * True if the user is an operator of the channel, the owner also has this
 */
export function IsOperator(channel: VoiceChannel, userId: string): boolean {
	return !!channel.permissionOverwrites.cache.get(userId)?.allow.has(PermissionFlagsBits.MoveMembers);
}

/**
 * Gets the member from the user option, replies if it is a bot, themselves or someone not in the server
 * Needs a deferred reply
 */
export async function GetOtherMember(interaction: ChatInputCommandInteraction): Promise<GuildMember | null> {
	const user = interaction.options.getUser("user", true);
	const member = await interaction.guild?.members.fetch(user.id).catch(() => null);

	const problem = user.bot ? "Bots can't be picked." : user.id === interaction.user.id ? "Pick someone else, not yourself." : !member ? "They aren't in the server." : null;
	if (problem || !member) {
		await interaction.editReply(Fail(problem ?? "They aren't in the server."));
		return null;
	}
	return member;
}

/**
 * Finds the temporary voice channel the command is for and checks that they manage it, replies if they dont
 * Needs a deferred reply
 */
export async function GetTempChannel(interaction: ChatInputCommandInteraction): Promise<VoiceChannel | null> {
	if (!interaction.guild) return null;

	const config = await GetTempConfig(interaction.guild.id);

	// the channel they picked, or the one they are in right now
	const channelId = interaction.options.getString("channel");
	const member = interaction.member as GuildMember;
	const channel = channelId ? interaction.guild.channels.cache.get(channelId) : member.voice.channel;

	if (!config.mainChannelId || !config.categoryId) {
		await interaction.editReply(Warn("Temporary voice channels aren't set up here."));
		return null;
	}

	if (!channel || !IsManagedTempChannel(channel, member, config)) {
		await interaction.editReply(
			channelId
				? Fail("That isn't a temporary channel you own.")
				: Warn("Join your temporary channel first, or pick one with `channel`."),
		);
		return null;
	}

	return channel;
}

/**
 * The autocomplete of the channel option, the temporary channels they manage
 */
export async function ChannelAutocomplete(interaction: AutocompleteInteraction): Promise<void> {
	const guild = interaction.guild;
	if (!guild) return interaction.respond([]);

	const config = await GetTempConfig(guild.id);
	if (!config.categoryId) return interaction.respond([]);

	const focusedValue = interaction.options.getFocused().toLowerCase();
	const member = guild.members.cache.get(interaction.user.id);
	if (!member) return interaction.respond([]);

	const channels = guild.channels.cache
		.filter((channel) => IsManagedTempChannel(channel, member, config) && channel.name.toLowerCase().includes(focusedValue))
		.first(25);

	return interaction.respond(channels.map((channel) => ({ name: channel.name, value: channel.id })));
}
