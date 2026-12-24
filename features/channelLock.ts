import type { Client, NewsChannel, TextChannel, User } from "discord.js";
import { EmbedBuilder, OverwriteType } from "discord.js";
import { OneAtATime } from "../utils/async.js";
import { IsTextChannel } from "../utils/channels.js";
import { COLORS } from "../utils/embeds.js";
import { Attempt, CouldNot } from "../utils/errorText.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { SendLog } from "../utils/logChannel.js";
import { GetStaffRoleIds, IsStaff } from "../utils/permissions.js";

const LOCK_PERMISSIONS = ["SendMessages", "SendMessagesInThreads", "CreatePublicThreads", "CreatePrivateThreads", "AddReactions"] as const;
type LockPermission = (typeof LOCK_PERMISSIONS)[number];

type SavedOverwrite = { id: string; type: OverwriteType; existed: boolean; before: Record<LockPermission, boolean | null> };
type ChannelLock = {
	guildId: string;
	lockedBy: string;
	lockedAt: number;
	overwrites: SavedOverwrite[];
	until?: number | null;
	unlockFailed?: boolean;
};

const lockStore = CreateJsonStore<Record<string, ChannelLock>>("./cache/channelLocks.json", () => ({}));

type LockableChannel = TextChannel | NewsChannel;

const ALREADY_LOCKED = "That channel is already locked. `/mod unlock` opens it first.";
const LockAlone = OneAtATime();

const UNLOCKED_COLOR = COLORS.success;

async function IsLocked(channelId: string): Promise<boolean> {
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

type Change = { id: string; type: OverwriteType; values: Record<string, boolean> };

const SetAll = (ids: string[], type: OverwriteType, allowed: boolean): Change[] =>
	ids.map((id) => ({ id, type, values: Object.fromEntries(LOCK_PERMISSIONS.map((permission) => [permission, allowed])) }));

async function LockChanges({ guild, client, permissionOverwrites }: LockableChannel): Promise<Change[]> {
	const staffRoleIds = await GetStaffRoleIds(guild);
	const botId = guild.members.me?.id ?? client.user.id;
	// denying @everyone doesn't stop these, their own overwrite wins
	const writers = [...permissionOverwrites.cache.filter(({ allow }) => LOCK_PERMISSIONS.some((permission) => allow.has(permission))).values()];

	const roleIds = writers.filter(({ id, type }) => type === OverwriteType.Role && !staffRoleIds.includes(id)).map(({ id }) => id);
	const memberIds: string[] = [];
	for (const { id } of writers.filter(({ id, type }) => type === OverwriteType.Member && id !== botId)) {
		const member = await guild.members.fetch(id).catch(() => null);
		if (!member || !(await IsStaff(member))) memberIds.push(id);
	}

	return [
		...SetAll(staffRoleIds, OverwriteType.Role, true),
		// so it can still say that the channel is unlocked
		...SetAll([botId], OverwriteType.Member, true),
		...SetAll([...new Set([guild.roles.everyone.id, ...roleIds])], OverwriteType.Role, false),
		...SetAll(memberIds, OverwriteType.Member, false),
	];
}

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

export async function LockChannel(channel: LockableChannel, lockedBy: User, until: number | null): Promise<Problem | null> {
	// two locks at once would save the locked state as "before"
	return LockAlone(channel.id, ALREADY_LOCKED, async () => ((await IsLocked(channel.id)) ? ALREADY_LOCKED : Lock(channel, lockedBy, until)));
}

async function Lock(channel: LockableChannel, lockedBy: User, until: number | null): Promise<Problem | null> {
	const saved: SavedOverwrite[] = [];
	const reason = `Locked by ${lockedBy.username}`;
	const changes = await LockChanges(channel);
	try {
		for (const { id, type, values } of changes) {
			saved.push(SaveOverwrite(channel, id, type));
			await channel.permissionOverwrites.edit(id, values, { reason, type });
		}
	} catch (error) {
		await RestoreOverwrites(channel, saved, "Lock failed").catch(() => null);
		return CouldNot("lock the channel", error);
	}

	const locks = await lockStore.Get();
	locks[channel.id] = { guildId: channel.guild.id, lockedBy: lockedBy.id, lockedAt: Date.now(), overwrites: saved, until };
	await lockStore.Save();
	return null;
}

export async function UnlockChannel(channel: LockableChannel, unlockedBy: User): Promise<Problem | null> {
	const lock = (await lockStore.Get())[channel.id];
	if (!lock) return "That channel isn't locked by me.";

	const problem = await Attempt("unlock the channel", RestoreOverwrites(channel, lock.overwrites, `Unlocked by ${unlockedBy.username}`));
	if (!problem) await ForgetLock(channel.id);
	return problem;
}

export async function ForgetLock(channelId: string): Promise<void> {
	const locks = await lockStore.Get();
	if (!(channelId in locks)) return;

	delete locks[channelId];
	await lockStore.Save();
}

export function UnlockedNotice(text = "Everyone can write here again."): EmbedBuilder {
	return new EmbedBuilder().setColor(UNLOCKED_COLOR).setTitle("🔓 Channel unlocked").setDescription(text);
}

export async function RunLockExpiry(client: Client): Promise<void> {
	const locks = await lockStore.Get();
	const now = Date.now();

	for (const [channelId, lock] of Object.entries(locks)) {
		if (!lock.until || lock.until > now) continue;
		const guild = client.guilds.cache.get(lock.guildId);
		if (!guild) continue;

		const channel = await guild.channels.fetch(channelId).catch(() => null);
		if (!IsTextChannel(channel)) {
			await ForgetLock(channelId);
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
		await SendLog(client, lock.guildId, `<#${channelId}> opened again, the lock from <@${lock.lockedBy}> ran out.`);
	}
}
