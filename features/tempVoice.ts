import type { AnySelectMenuInteraction, CategoryChannel, Client, Guild, GuildBasedChannel, GuildMember, Message, OverwriteData, Role, VoiceChannel, VoiceState } from "discord.js";
import { ButtonBuilder, ButtonStyle, ChannelType, ContainerBuilder, OverwriteType, PermissionFlagsBits, PermissionsBitField, UserSelectMenuBuilder } from "discord.js";
import { LayoutMessage, Row, Text } from "../utils/components.js";
import { GetServerConfig } from "../utils/configManager.js";
import { COLORS, Fail, Notice } from "../utils/embeds.js";
import { Attempt, SafeError } from "../utils/errorText.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { RateLimit } from "../utils/rateLimit.js";
import { Respond } from "../utils/respond.js";
import { RenameChannel } from "../utils/renameLimit.js";
import { BLOCKED_WORD_TEXT, FindBlockedWord } from "./automod.js";

const BITRATE = 96000;
export const VOICE_PANEL_ID = "tempvc";
export const MAX_VOICE_USERS = 99;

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

/** Owners and operators have the permission in their own channel, moderators have it everywhere */
export const ManagesTempChannel = (member: GuildMember, channel: VoiceChannel): boolean => channel.permissionsFor(member).has(PermissionFlagsBits.MoveMembers);

async function GetViewerRole(guild: Guild): Promise<Role> {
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

export const IsLocked = (channel: VoiceChannel): boolean =>
	!!channel.permissionOverwrites.cache.get(channel.guild.roles.everyone.id)?.deny.has(PermissionFlagsBits.Connect);

// null and not true, that would also let in people whose role can't connect
export const LockChannel = (channel: VoiceChannel, locked: boolean): Promise<Problem | null> =>
	Attempt("change the whitelist", channel.permissionOverwrites.edit(channel.guild.roles.everyone, { Connect: locked ? false : null }));

async function ChangeVisibility(channel: VoiceChannel, everyone: boolean): Promise<void> {
	if (!everyone) {
		const canJoin = channel.permissionOverwrites.cache.filter(({ type, allow }) => type === OverwriteType.Member && allow.has(PermissionFlagsBits.Connect));
		for (const { id } of canJoin.values()) await channel.permissionOverwrites.edit(id, { ViewChannel: true });
	}
	await channel.permissionOverwrites.edit(await GetViewerRole(channel.guild), { ViewChannel: everyone });
}

export const ShowChannel = (channel: VoiceChannel, everyone: boolean): Promise<Problem | null> => Attempt("change the visibility", ChangeVisibility(channel, everyone));

export const LimitChannel = (channel: VoiceChannel, users: number): Promise<Problem | null> => Attempt("change the limit", channel.setUserLimit(users));

export const InviteToChannel = (channel: VoiceChannel, userId: string): Promise<Problem | null> =>
	Attempt("invite them", channel.permissionOverwrites.edit(userId, { ViewChannel: true, Connect: true, Speak: true }));

export const RenameTempChannel = async (channel: VoiceChannel, name: string): Promise<Problem | null> =>
	(await FindBlockedWord(channel.guild.id, name)) ? BLOCKED_WORD_TEXT : RenameChannel(channel, name);

type PanelState = { locked: boolean; visible: boolean };

async function ReadPanelState(channel: VoiceChannel): Promise<PanelState> {
	const viewers = await GetViewerRole(channel.guild);
	return { locked: IsLocked(channel), visible: viewers.permissionsIn(channel).has(PermissionFlagsBits.ViewChannel) };
}

function BuildVoicePanel(ownerId: string, { locked, visible }: PanelState) {
	const Button = (action: string, emoji: string, label: string) =>
		new ButtonBuilder().setCustomId(`${VOICE_PANEL_ID}:${action}`).setEmoji(emoji).setLabel(label).setStyle(ButtonStyle.Secondary);

	const box = new ContainerBuilder()
		.setAccentColor(COLORS.info)
		.addTextDisplayComponents(Text(`### 🔊 Your voice channel\n<@${ownerId}>, you can change it here.`))
		.addActionRowComponents(
			Row(
				Button("name", "✏️", "Name"),
				Button("limit", "👥", "Limit"),
				locked ? Button("unlock", "🔓", "Unlock") : Button("lock", "🔒", "Lock"),
				visible ? Button("hide", "🙈", "Hide") : Button("show", "👁️", "Show"),
			),
		)
		.addActionRowComponents(
			Row(new UserSelectMenuBuilder().setCustomId(VOICE_PANEL_ID).setPlaceholder("Invite someone")),
		);
	return LayoutMessage(box);
}

/** Told what changed, discord hasn't always sent the new permissions back yet */
export async function RefreshVoicePanel(message: Message<true>, channel: VoiceChannel, changed: Partial<PanelState>): Promise<void> {
	const ownerId = await GetTempOwner(channel.id);
	if (ownerId) await message.edit(BuildVoicePanel(ownerId, { ...(await ReadPanelState(channel)), ...changed })).catch(() => null);
}

/** The temporary channel the panel is in, or null after telling them that they can't change it */
export async function GetPanelChannel(interaction: GuildButtonInteraction | AnySelectMenuInteraction<"cached">): Promise<VoiceChannel | null> {
	const channel = interaction.channel as VoiceChannel;
	if (ManagesTempChannel(interaction.member, channel)) return channel;

	await Respond(interaction, Fail("Only the owner and operators of this channel can do that."));
	return null;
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

	await channel.send({ ...BuildVoicePanel(member.id, { locked: false, visible: true }), allowedMentions: { users: [member.id] } }).catch(() => null);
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
