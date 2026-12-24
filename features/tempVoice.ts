import type { CategoryChannel, Client, Guild, GuildBasedChannel, GuildMember, OverwriteData, Role, VoiceChannel, VoiceState } from "discord.js";
import { ChannelType, EmbedBuilder, OverwriteType, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { GetServerConfig } from "../utils/configManager.js";
import { COLORS, Notice } from "../utils/embeds.js";
import { SafeError } from "../utils/errorText.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { RateLimit } from "../utils/rateLimit.js";
import { RenameChannel } from "../utils/renameLimit.js";

const BITRATE = 96000;

const ownerStore = CreateJsonStore<Record<string, string>>("./cache/tempvcOwners.json", () => ({}));

export const GetTempOwner = async (channelId: string): Promise<string | undefined> => (await ownerStore.Get())[channelId];

async function SetTempOwner(channelId: string, userId: string): Promise<void> {
	(await ownerStore.Get())[channelId] = userId;
	await ownerStore.Save();
}

async function DeleteTempChannel(channel: VoiceChannel): Promise<void> {
	delete (await ownerStore.Get())[channel.id];
	await ownerStore.Save();
	await channel.delete().catch(() => null);
}

type TempVoiceSettings = { joinChannelId: string; categoryId: string };

export async function GetTempVoiceSettings(guildId: string): Promise<TempVoiceSettings | null> {
	const joinChannelId = await GetServerConfig(guildId, "tempVcMainChannel");
	const categoryId = await GetServerConfig(guildId, "tempvcCategory");
	return joinChannelId && categoryId ? { joinChannelId, categoryId } : null;
}

export const IsInTempCategory = (channel: GuildBasedChannel, { joinChannelId, categoryId }: TempVoiceSettings): channel is VoiceChannel =>
	channel.type === ChannelType.GuildVoice && channel.id !== joinChannelId && channel.parentId === categoryId;

// a channel an admin put in the category by hand has no member who can move people, so it is never deleted
const IsTempChannel = (channel: GuildBasedChannel, settings: TempVoiceSettings): channel is VoiceChannel =>
	IsInTempCategory(channel, settings) &&
	channel.permissionOverwrites.cache.some(({ type, allow }) => type === OverwriteType.Member && allow.has(PermissionFlagsBits.MoveMembers));

export const IsOwnerOrOperator = (channel: VoiceChannel, userId: string): boolean =>
	!!channel.permissionOverwrites.cache.get(userId)?.allow.has(PermissionFlagsBits.MoveMembers);

export async function GetViewerRole(guild: Guild): Promise<Role> {
	const verifiedRoleId = await GetServerConfig(guild.id, "verifiedRoleId");
	return guild.roles.cache.get(verifiedRoleId ?? "") ?? guild.roles.everyone;
}

export async function ChangeTempOwner(channel: VoiceChannel, fromId: string, toId: string): Promise<void> {
	await channel.permissionOverwrites.edit(toId, { ViewChannel: true, Connect: true, Speak: true, MoveMembers: true });
	await channel.permissionOverwrites.edit(fromId, { MoveMembers: null });
	await SetTempOwner(channel.id, toId);
	await channel
		.send({ content: `<@${toId}>`, embeds: [Notice("info", "You now own this channel.")], allowedMentions: { users: [toId] } })
		.catch(() => null);
}

const DefaultName = (owner: GuildMember) => `${owner.displayName}'s VC`;

async function HandOver(channel: VoiceChannel, owner: GuildMember): Promise<void> {
	const people = channel.members.filter((member) => !member.user.bot && member.id !== owner.id);
	const next = people.find((member) => IsOwnerOrOperator(channel, member.id)) ?? people.first();
	if (!next) return;

	await ChangeTempOwner(channel, owner.id, next.id);
	if (channel.name === DefaultName(owner)) await RenameChannel(channel, DefaultName(next));
}

type Grant = { id: string; type: OverwriteType; allow: bigint[] };

// a channel made with overwrites of its own doesn't get the category's
function BuildOverwrites(guild: Guild, categoryId: string, grants: Grant[]): OverwriteData[] {
	// discord refuses the whole channel over a permission the bot doesn't have itself
	const mine = (guild.members.me as GuildMember).permissions;
	const settable = mine.has(PermissionFlagsBits.Administrator) ? PermissionsBitField.All : mine.bitfield & ~PermissionFlagsBits.ManageRoles;

	const category = guild.channels.cache.get(categoryId) as CategoryChannel;
	const overwrites = new Map<string, { type: OverwriteType; allow: bigint; deny: bigint }>();
	for (const { id, type, allow, deny } of category.permissionOverwrites.cache.values()) {
		overwrites.set(id, { type, allow: allow.bitfield & settable, deny: deny.bitfield & settable });
	}
	for (const { id, type, allow } of grants) {
		const granted = PermissionsBitField.resolve(allow);
		const inherited = overwrites.get(id) ?? { allow: 0n, deny: 0n };
		overwrites.set(id, { type, allow: inherited.allow | granted, deny: inherited.deny & ~granted });
	}
	return [...overwrites].map(([id, overwrite]) => ({ id, ...overwrite }));
}

const creations = RateLimit(5 * 1000);

async function CreateTempChannel(state: VoiceState, member: GuildMember, categoryId: string): Promise<void> {
	if (!creations.Try(member.id)) {
		await state.disconnect("Too many temporary channels at once").catch(() => null);
		return;
	}

	const { ViewChannel, Connect, Speak, MoveMembers } = PermissionFlagsBits;
	const guild = member.guild;
	let channel: VoiceChannel | null = null;
	try {
		channel = await guild.channels.create({
			name: DefaultName(member),
			type: ChannelType.GuildVoice,
			parent: categoryId,
			bitrate: BITRATE,
			permissionOverwrites: BuildOverwrites(guild, categoryId, [
				{ id: member.id, type: OverwriteType.Member, allow: [ViewChannel, Connect, Speak, MoveMembers] },
				{ id: (await GetViewerRole(guild)).id, type: OverwriteType.Role, allow: [ViewChannel] },
			]),
		});
		await SetTempOwner(channel.id, member.id);
		await state.setChannel(channel);
	} catch (error) {
		console.error("Could not create a temporary voice channel:", SafeError(error));
		// they left before the move, so nothing would delete it later
		if (channel) await DeleteTempChannel(channel);
		return;
	}

	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle("Your voice channel")
		.setDescription("`/tempvc name` · `/tempvc limit` · `/tempvc visibility` · `/tempvc invite`\n-# Whitelist is off by default.");
	await channel.send({ content: `<@${member.id}>`, embeds: [embed], allowedMentions: { users: [member.id] } }).catch(() => null);
}

export async function UpdateTempChannels(before: VoiceState, after: VoiceState): Promise<void> {
	const settings = await GetTempVoiceSettings(after.guild.id);
	if (!settings) return;

	const left = before.channel;
	if (left && IsTempChannel(left, settings)) {
		if (left.members.size === 0) await DeleteTempChannel(left);
		else if (before.member && (await GetTempOwner(left.id)) === before.member.id) {
			// they still get their new channel when the old one is gone before it is handed over
			await HandOver(left, before.member).catch((error) => console.error("Could not hand over a temporary channel:", SafeError(error)));
		}
	}

	if (after.channelId === settings.joinChannelId && after.member) await CreateTempChannel(after, after.member, settings.categoryId);
}

export async function SweepTempChannels(client: Client): Promise<void> {
	const owners = await ownerStore.Get();
	for (const channelId of Object.keys(owners)) {
		if (!client.channels.cache.has(channelId)) delete owners[channelId];
	}
	await ownerStore.Save();

	for (const guild of client.guilds.cache.values()) {
		const settings = await GetTempVoiceSettings(guild.id);
		if (!settings) continue;

		for (const channel of guild.channels.cache.values()) {
			if (IsTempChannel(channel, settings) && channel.members.size === 0) await DeleteTempChannel(channel);
		}
	}
}
