import type { AutocompleteInteraction, GuildBasedChannel, GuildMember, SlashCommandSubcommandBuilder, VoiceChannel } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { GetTempVoiceSettings, IsInTempCategory } from "../../../features/tempVoice.js";
import type { Choice } from "../../../utils/choices.js";
import { FindChoices, ToChoice } from "../../../utils/choices.js";
import { Fail, Warn } from "../../../utils/embeds.js";

export const WithChannelOption = (subcommand: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder =>
	subcommand.addStringOption((option) =>
		option
			.setName("channel")
			.setDescription("Your temporary voice channel (default: the one you are in)")
			.setRequired(false)
			.setAutocomplete(true),
	);

/** Owners and operators have the permission in their own channel, moderators have it everywhere */
const Manages = (member: GuildMember, channel: GuildBasedChannel): boolean => !!channel.permissionsFor(member)?.has(PermissionFlagsBits.MoveMembers);

export async function StartTempCommand(interaction: GuildCommandInteraction): Promise<VoiceChannel | null> {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const { guild, member } = interaction;
	const settings = await GetTempVoiceSettings(guild.id);
	if (!settings) {
		await interaction.editReply(Warn("Temporary voice channels aren't set up here."));
		return null;
	}

	const pickedId = interaction.options.getString("channel");
	const channel = pickedId ? guild.channels.cache.get(pickedId) : member.voice.channel;
	if (channel && IsInTempCategory(channel, settings) && Manages(member, channel)) return channel;

	await interaction.editReply(pickedId ? Fail("That isn't a temporary channel you own.") : Warn("Join your temporary channel first, or pick one with `channel`."));
	return null;
}

export async function ChannelChoices(typed: string, { guild, member }: AutocompleteInteraction<"cached">): Promise<Choice[]> {
	const settings = await GetTempVoiceSettings(guild.id);
	if (!settings) return [];

	const channels = [...guild.channels.cache.values()].filter((channel) => IsInTempCategory(channel, settings) && Manages(member, channel));
	return FindChoices(channels, typed, ({ name }) => name, ({ name, id }) => ToChoice(name, id));
}

export async function GetOtherMember(interaction: GuildCommandInteraction): Promise<GuildMember | null> {
	const user = interaction.options.getUser("user", true);
	const member = await interaction.guild.members.fetch(user.id).catch(() => null);
	if (member && !user.bot && user.id !== interaction.user.id) return member;

	await interaction.editReply(Fail(user.bot ? "Bots can't be picked." : member ? "Pick someone else, not yourself." : "They aren't in the server."));
	return null;
}
