import type { Client, NewsChannel, TextChannel, User } from "discord.js";
import { ChannelType, EmbedBuilder, OverwriteType, PermissionFlagsBits } from "discord.js";
import { COLORS } from "../utils/embeds.js";
import { ExplainError } from "../utils/errorText.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { SendLog } from "../utils/logChannel.js";

// /mod lock and /mod unlock, and the timer that opens a lock with a duration again

// what a lock takes away, and what unlock gives back
const LOCK_PERMISSIONS = ["SendMessages", "SendMessagesInThreads", "CreatePublicThreads", "CreatePrivateThreads", "AddReactions"] as const;
type LockPermission = (typeof LOCK_PERMISSIONS)[number];

// true is allowed, false is denied, null is neither (it follows the server roles)
type SavedOverwrite = { id: string; type: OverwriteType; existed: boolean; before: Record<LockPermission, boolean | null> };
type ChannelLock = {
	guildId: string;
	lockedBy: string;
	lockedAt: number;
	overwrites: SavedOverwrite[];
	/** When it opens by itself, null or missing if only /mod unlock opens it */
	until?: number | null;
	/** Set when opening it by itself failed, so the log only hears about it once */
	unlockFailed?: boolean;
};

// the overwrites from before the lock are saved, so unlock puts back exactly what was there (also after a restart)
const lockStore = CreateJsonStore<Record<string, ChannelLock>>("./cache/channelLocks.json", () => ({}));

export type LockableChannel = TextChannel | NewsChannel;

export const UNLOCKED_COLOR = COLORS.success;

export async function IsLocked(channelId: string): Promise<boolean> {
	return channelId in (await lockStore.Get());
}

function SaveOverwrite(channel: LockableChannel, id: string, type: OverwriteType): SavedOverwrite {
	const overwrite = channel.permissionOverwrites.cache.get(id);
	const before = Object.fromEntries(
		LOCK_PERMISSIONS.map((permission) => {
			if (overwrite?.allow.has(permission)) return [permission, true];
			if (overwrite?.deny.has(permission)) return [permission, false];
			return [permission, null];
		}),
	) as Record<LockPermission, boolean | null>;

	return { id, type, existed: !!overwrite, before };
}

const AllowsWriting = (channel: LockableChannel, id: string) => {
	const overwrite = channel.permissionOverwrites.cache.get(id);
	return !!overwrite && LOCK_PERMISSIONS.some((permission) => overwrite.allow.has(permission));
};

/**
 * Puts the saved overwrites back, one that didn't exist before is removed if the lock was all it held
 * One that fails doesn't stop the rest, the first error is thrown at the end
 */
async function RestoreOverwrites(channel: LockableChannel, saved: SavedOverwrite[], reason: string): Promise<void> {
	let firstError: unknown = null;

	for (const overwrite of [...saved].reverse()) {
		try {
			await channel.permissionOverwrites.edit(overwrite.id, overwrite.before, { reason, type: overwrite.type });

			const now = channel.permissionOverwrites.cache.get(overwrite.id);
			if (!overwrite.existed && now && now.allow.bitfield === 0n && now.deny.bitfield === 0n) {
				await now.delete(reason);
			}
		} catch (error) {
			firstError ??= error;
		}
	}

	if (firstError) throw firstError;
}

const locking = new Set<string>();

/**
 * Stops everyone except the staff from writing in the channel
 * @everyone and every non-staff role that was allowed to write get denied, the staff roles and the bot get allowed
 * @param until When it opens by itself, null for only /mod unlock
 * @returns Why it couldn't be locked, null if it was
 */
export async function LockChannel(channel: LockableChannel, lockedBy: User, staffRoleIds: string[], until: number | null = null): Promise<string | null> {
	// two locks at once would save the locked state as "before", and unlock would put the lock back
	if (locking.has(channel.id) || (await IsLocked(channel.id))) return "That channel is already locked. `/mod unlock` opens it first.";
	locking.add(channel.id);
	try {
		return await Lock(channel, lockedBy, staffRoleIds, until);
	} finally {
		locking.delete(channel.id);
	}
}

/** A member is staff if they have a staff role or are an admin, their own overwrite is left alone */
async function IsStaffMember(channel: LockableChannel, id: string, staffRoleIds: string[]): Promise<boolean> {
	const member = channel.guild.members.cache.get(id) ?? (await channel.guild.members.fetch(id).catch(() => null));
	return !!member && (member.permissions.has(PermissionFlagsBits.Administrator) || staffRoleIds.some((roleId) => member.roles.cache.has(roleId)));
}

async function Lock(channel: LockableChannel, lockedBy: User, staffRoleIds: string[], until: number | null): Promise<string | null> {
	const guild = channel.guild;
	const botId = guild.members.me?.id ?? channel.client.user.id;
	const deny = Object.fromEntries(LOCK_PERMISSIONS.map((permission) => [permission, false]));
	const allow = Object.fromEntries(LOCK_PERMISSIONS.map((permission) => [permission, true]));

	const writers = channel.permissionOverwrites.cache.filter((overwrite) => AllowsWriting(channel, overwrite.id));
	// a member with their own overwrite that allows writing could still write, unless they are staff or the bot
	const memberWriters: string[] = [];
	for (const overwrite of writers.filter((overwrite) => overwrite.type === OverwriteType.Member && overwrite.id !== botId).values()) {
		if (!(await IsStaffMember(channel, overwrite.id, staffRoleIds))) memberWriters.push(overwrite.id);
	}

	const toDeny = [
		...[guild.roles.everyone.id, ...writers.filter((overwrite) => overwrite.type === OverwriteType.Role && !staffRoleIds.includes(overwrite.id)).map((overwrite) => overwrite.id)].map(
			(id) => ({ id, type: OverwriteType.Role, values: deny }),
		),
		...memberWriters.map((id) => ({ id, type: OverwriteType.Member, values: deny })),
	];
	const toAllow = [
		...staffRoleIds.map((id) => ({ id, type: OverwriteType.Role, values: allow })),
		// the bot has to be able to say that it is unlocked
		{ id: botId, type: OverwriteType.Member, values: allow },
	];

	const saved: SavedOverwrite[] = [];
	const reason = `Locked by ${lockedBy.username}`;
	try {
		for (const change of [...toAllow, ...toDeny]) {
			saved.push(SaveOverwrite(channel, change.id, change.type));
			await channel.permissionOverwrites.edit(change.id, change.values, { reason, type: change.type });
		}
	} catch (error) {
		// half a lock is worse than none, what was changed goes back
		await RestoreOverwrites(channel, saved, "Lock failed").catch(() => null);
		return `Couldn't lock it: ${ExplainError(error)}`;
	}

	const locks = await lockStore.Get();
	locks[channel.id] = { guildId: guild.id, lockedBy: lockedBy.id, lockedAt: Date.now(), overwrites: saved, until };
	await lockStore.Save();
	return null;
}

/**
 * Gives back exactly the permissions the channel had before /mod lock
 * @returns Why it couldn't be unlocked, null if it was
 */
export async function UnlockChannel(channel: LockableChannel, unlockedBy: User): Promise<string | null> {
	const locks = await lockStore.Get();
	const lock = locks[channel.id];
	if (!lock) return "That channel isn't locked by me.";

	try {
		await RestoreOverwrites(channel, lock.overwrites, `Unlocked by ${unlockedBy.username}`);
	} catch (error) {
		return `Couldn't unlock it: ${ExplainError(error)}`;
	}

	delete locks[channel.id];
	await lockStore.Save();
	return null;
}

/** For a deleted channel, its saved lock is no use anymore */
export async function ForgetLock(channelId: string): Promise<void> {
	const locks = await lockStore.Get();
	if (!(channelId in locks)) return;

	delete locks[channelId];
	await lockStore.Save();
}

/** The message in the channel when it opens again */
export function UnlockedNotice(text = "Everyone can write here again."): EmbedBuilder {
	return new EmbedBuilder().setColor(UNLOCKED_COLOR).setTitle("🔓 Channel unlocked").setDescription(text);
}

/**
 * Opens the locks whose time is up, runs every minute and when the bot starts
 * A deleted channel only loses its saved lock, one that fails to open is tried again and logged once
 */
export async function RunLockExpiry(client: Client): Promise<void> {
	const locks = await lockStore.Get();
	const now = Date.now();

	for (const [channelId, lock] of Object.entries(locks)) {
		if (!lock.until || lock.until > now) continue;
		// the bot isn't in that server right now, it waits until it is
		const guild = client.guilds.cache.get(lock.guildId);
		if (!guild) continue;

		const channel = await guild.channels.fetch(channelId).catch(() => null);
		if (channel?.type !== ChannelType.GuildText && channel?.type !== ChannelType.GuildAnnouncement) {
			delete locks[channelId];
			await lockStore.Save();
			continue;
		}

		const problem = await UnlockChannel(channel, client.user as User);
		if (problem) {
			if (!lock.unlockFailed) {
				lock.unlockFailed = true;
				await lockStore.Save();
				await SendLog(client, lock.guildId, `⚠️ The lock of <#${channelId}> ran out but it didn't open: ${problem} I'll keep trying, \`/mod unlock\` works too.`);
			}
			continue;
		}

		await channel.send({ embeds: [UnlockedNotice("The lock ran out, everyone can write here again.")] }).catch(() => null);
		await SendLog(client, lock.guildId, `🔓 <#${channelId}> opened again, the lock from <@${lock.lockedBy}> ran out.`);
	}
}
