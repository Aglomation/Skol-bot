import type { CommandInteraction, GuildBasedChannel, GuildMember, GuildTextBasedChannel } from "discord.js";
import { ChannelType, PermissionFlagsBits } from "discord.js";
import { GetFullServerConfig, GetServerConfig } from "./configManager.js";
import { Fail } from "./embeds.js";
import { JoinWithAnd } from "./format.js";

/**
 * A channel everyone, or every verified member, can read
 * Staff channels, tickets, private threads and nsfw channels aren't, so nothing from them is shown somewhere more people see it
 */
export function IsPublicChannel(channel: GuildTextBasedChannel, verifiedRoleId: string | null): boolean {
	if (channel.type === ChannelType.PrivateThread) return false;
	if ("nsfw" in channel && channel.nsfw) return false;

	const canSee = (roleId: string) => channel.permissionsFor(roleId)?.has(PermissionFlagsBits.ViewChannel) ?? false;
	return canSee(channel.guild.roles.everyone.id) || (!!verifiedRoleId && canSee(verifiedRoleId));
}

/**
 * Checks if the member is allowed to use a command, replies if they arent
 * Needs a deferred reply
 * Dev servers (isDevServer in the database) skip the check so everything can be tested.
 * A server without a config does NOT skip it, so a missing config never opens up a command
 */
export async function HasPermission(
	interaction: CommandInteraction,
	permission: bigint,
): Promise<boolean> {
	if (!interaction.guild) return false;

	const executor = interaction.member as GuildMember;
	if (executor.permissions.has(permission)) return true;
	if ((await GetFullServerConfig(interaction.guild.id, true))?.isDevServer === true) return true;

	await interaction.editReply(Fail("You don't have permission to use this."));
	return false;
}

/**
 * Checks if a moderator is allowed to act on a member, nobody can touch someone with the same or a higher top role
 * The server owner can act on anyone, except themselves
 * @returns Why it isn't allowed, null if it is
 */
export function CheckHierarchy(executor: GuildMember, target: GuildMember): string | null {
	if (target.id === executor.id) return "You can't do that to yourself.";
	if (target.id === target.client.user?.id) return "I won't do that to myself.";
	if (target.id === target.guild.ownerId) return "You can't do that to the server owner.";
	if (executor.id === executor.guild.ownerId) return null;

	if (executor.roles.highest.comparePositionTo(target.roles.highest) <= 0) {
		return "Their highest role is the same as or higher than yours.";
	}

	return null;
}

export const VERIFY_FIRST_TEXT = "Du måste verifiera dig först, tryck på verify-knappen.";

export async function IsVerified(member: GuildMember): Promise<boolean> {
	const config = await GetFullServerConfig(member.guild.id);
	return !!config?.verifiedRoleId && member.roles.cache.has(config.verifiedRoleId);
}

/**
 * Staff are the admins and the people with the mod or admin role of the server
 */
export async function IsStaff(member: GuildMember): Promise<boolean> {
	if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;

	const modRoleId = await GetServerConfig(member.guild.id, "modRoleId");
	const adminRoleId = await GetServerConfig(member.guild.id, "adminRoleId");

	return [modRoleId, adminRoleId].some((id) => !!id && member.roles.cache.has(id));
}

const PermissionName = (flag: bigint): string =>
	(Object.entries(PermissionFlagsBits).find(([, value]) => value === flag)?.[0] ?? "Unknown").replace(/([a-z])([A-Z])/g, "$1 $2");

/** @returns what to tell the member when the bot lacks any of the permissions in the channel, null if it has them all */
export function BotPermissionProblem(channel: GuildBasedChannel, permissions: bigint[]): string | null {
	const me = channel.guild.members.me;
	const has = me ? channel.permissionsFor(me) : null;
	const missing = permissions.filter((permission) => !has?.has(permission)).map((permission) => `**${PermissionName(permission)}**`);
	return missing.length > 0 ? `I need ${JoinWithAnd(missing)} in <#${channel.id}>.` : null;
}
