import type { Guild, GuildBasedChannel, GuildMember, GuildTextBasedChannel, RepliableInteraction } from "discord.js";
import { ChannelType, PermissionFlagsBits } from "discord.js";
import { GetFullServerConfig, GetServerConfig } from "./configManager.js";
import { Fail } from "./embeds.js";
import { JoinWithAnd } from "./format.js";
import { Respond } from "./respond.js";

export function IsPublicChannel(channel: GuildTextBasedChannel, verifiedRoleId: string | null): boolean {
	if (channel.type === ChannelType.PrivateThread) return false;
	if ("nsfw" in channel && channel.nsfw) return false;

	const canSee = (roleId: string) => channel.permissionsFor(roleId)?.has(PermissionFlagsBits.ViewChannel) ?? false;
	return canSee(channel.guild.roles.everyone.id) || (!!verifiedRoleId && canSee(verifiedRoleId));
}

export async function MayUse(member: GuildMember, permission: bigint): Promise<boolean> {
	return member.permissions.has(permission) || (await GetFullServerConfig(member.guild.id, true))?.isDevServer === true;
}

export async function HasPermission(interaction: RepliableInteraction, permission: bigint): Promise<boolean> {
	if (!interaction.inCachedGuild()) return false;
	if (await MayUse(interaction.member, permission)) return true;

	await Respond(interaction, Fail("You don't have permission to use this."));
	return false;
}

export function CanView(member: GuildMember, channelId: string): boolean {
	const channel = member.guild.channels.cache.get(channelId);
	// an archived thread isn't cached, only admins are sure to see it
	if (!channel) return member.permissions.has(PermissionFlagsBits.Administrator);
	return channel.permissionsFor(member).has(PermissionFlagsBits.ViewChannel);
}

export function SeenByAllReaders(source: GuildBasedChannel, readers: GuildBasedChannel): boolean {
	// a private thread is only for who was added to it, and the ones who manage threads
	const needed = source.type === ChannelType.PrivateThread ? [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageThreads] : PermissionFlagsBits.ViewChannel;
	return readers.guild.members.cache.every(
		(member) => member.user.bot || !readers.permissionsFor(member)?.has(PermissionFlagsBits.ViewChannel) || !!source.permissionsFor(member)?.has(needed),
	);
}

export function CheckHierarchy(executor: GuildMember, target: GuildMember): Problem | null {
	if (target.id === executor.id) return "You can't do that to yourself.";
	if (target.id === target.client.user?.id) return "I won't do that to myself.";
	if (target.id === target.guild.ownerId) return "You can't do that to the server owner.";
	if (executor.id === executor.guild.ownerId) return null;

	if (executor.roles.highest.comparePositionTo(target.roles.highest) <= 0) {
		return "Their highest role is the same as or higher than yours.";
	}

	return null;
}

const VERIFY_FIRST_TEXT = "Du måste verifiera dig först, tryck på verify-knappen.";

async function HasConfigRole(member: GuildMember, key: "verifiedRoleId" | "teacherRoleId"): Promise<boolean> {
	const roleId = await GetServerConfig(member.guild.id, key);
	return !!roleId && member.roles.cache.has(roleId);
}

export const IsVerified = (member: GuildMember): Promise<boolean> => HasConfigRole(member, "verifiedRoleId");
export const IsTeacher = (member: GuildMember): Promise<boolean> => HasConfigRole(member, "teacherRoleId");

export async function CheckVerified(interaction: RepliableInteraction<"cached">): Promise<boolean> {
	if (await IsVerified(interaction.member)) return true;
	await Respond(interaction, Fail(VERIFY_FIRST_TEXT));
	return false;
}

export async function GetStaffRoleIds(guild: Guild): Promise<string[]> {
	const roleIds = [await GetServerConfig(guild.id, "modRoleId"), await GetServerConfig(guild.id, "adminRoleId")];
	return roleIds.filter((id): id is string => !!id && guild.roles.cache.has(id));
}

export async function IsStaff(member: GuildMember): Promise<boolean> {
	if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
	return (await GetStaffRoleIds(member.guild)).some((id) => member.roles.cache.has(id));
}

const PermissionName = (flag: bigint): string =>
	(Object.entries(PermissionFlagsBits).find(([, value]) => value === flag)?.[0] ?? "Unknown").replace(/([a-z])([A-Z])/g, "$1 $2");

export const SendPermission = (channel: GuildBasedChannel): bigint => (channel.isThread() ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages);

export function BotPermissionProblem(channel: GuildBasedChannel, permissions: bigint[]): Problem | null {
	const me = channel.guild.members.me;
	const has = me ? channel.permissionsFor(me) : null;
	const missing = permissions
		.map((permission) => (permission === PermissionFlagsBits.SendMessages ? SendPermission(channel) : permission))
		.filter((permission) => !has?.has(permission))
		.map((permission) => `**${PermissionName(permission)}**`);
	return missing.length > 0 ? `I need ${JoinWithAnd(missing)} in <#${channel.id}>.` : null;
}

export const EMBED_PERMISSIONS = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks];

export function PostProblem(channel: GuildTextBasedChannel, member: GuildMember, botNeeds: bigint[] = []): Problem | null {
	if (!channel.permissionsFor(member).has(SendPermission(channel))) return `You can't send messages in <#${channel.id}>.`;
	return BotPermissionProblem(channel, [...EMBED_PERMISSIONS, ...botNeeds]);
}
