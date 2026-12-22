import type { Client, Guild, GuildMember, Invite } from "discord.js";
import { SafeError } from "../utils/errorText.js";
import { CreateJsonStore } from "../utils/jsonStore.js";

// Who invited whom, in cache/invites.json. Discord doesn't say which invite a new member used,
// so the use counts are remembered and compared when someone joins, that needs the Manage Server permission

type Known = { inviterId: string | null; uses: number; maxUses: number; expiresAt: number | null; deletedAt?: number };
export type UsedInvite = { code: string; inviterId: string };

// a one use invite disappears as it is used, sometimes before we hear about the join
const JUST_GONE_MS = 10 * 1000;

// guilds is guild -> member -> who invited them, imported is the guilds where the old ones have been fetched
type Saved = { guilds: Record<string, Record<string, string>>; imported: string[] };
const store = CreateJsonStore<Saved>("./cache/invites.json", () => ({ guilds: {}, imported: [] }));
const snapshots = new Map<string, Map<string, Known>>();
let queue: Promise<unknown> = Promise.resolve();

const ToKnown = (invite: Invite): Known => ({
	inviterId: invite.inviterId,
	uses: invite.uses ?? 0,
	maxUses: invite.maxUses ?? 0,
	expiresAt: invite.expiresTimestamp,
});

/** Used up just now, not deleted by hand or run out of time a while ago */
function CouldBeUsedUp(invite: Known): boolean {
	const recently = Date.now() - JUST_GONE_MS;
	return invite.uses === invite.maxUses - 1 && (!invite.deletedAt || invite.deletedAt > recently) && (!invite.expiresAt || invite.expiresAt > recently);
}

async function FetchInvites(guild: Guild): Promise<Map<string, Known> | null> {
	try {
		const invites = await guild.invites.fetch({ cache: false });
		return new Map(invites.map((invite) => [invite.code, ToKnown(invite)]));
	} catch (error) {
		console.warn(`Can't read the invites of ${guild.name} (needs Manage Server), joins won't say who invited:`, SafeError(error));
		return null;
	}
}

export async function LoadInvites(client: Client): Promise<void> {
	for (const guild of client.guilds.cache.values()) {
		const invites = await FetchInvites(guild);
		if (invites) snapshots.set(guild.id, invites);
	}
}

export function TrackInvite(invite: Invite): void {
	if (invite.guild) snapshots.get(invite.guild.id)?.set(invite.code, ToKnown(invite));
}

export function NoteInviteDeleted(invite: Invite): void {
	const known = invite.guild && snapshots.get(invite.guild.id)?.get(invite.code);
	if (known) known.deletedAt = Date.now();
}

/** @returns the invite that was used since the last look, null if it can't be told apart */
async function FindUsedInvite(guild: Guild): Promise<UsedInvite | null> {
	const before = snapshots.get(guild.id);
	const now = await FetchInvites(guild);
	if (!now) return null;
	snapshots.set(guild.id, now);
	if (!before) return null;

	let used = [...now].filter(([code, invite]) => invite.uses > (before.get(code)?.uses ?? 0));
	if (used.length === 0) {
		used = [...before].filter(([code, invite]) => !now.has(code) && CouldBeUsedUp(invite));
	}
	if (used.length !== 1) return null;

	const [code, invite] = used[0];
	// only one use is accounted for, someone who joined at the same moment can still be matched
	if (now.has(code)) now.set(code, { ...invite, uses: (before.get(code)?.uses ?? 0) + 1 });
	return invite.inviterId ? { code, inviterId: invite.inviterId } : null;
}

async function SaveInviter(member: GuildMember): Promise<UsedInvite | null> {
	const used = await FindUsedInvite(member.guild);
	if (!used || used.inviterId === member.id) return null;

	const { guilds } = await store.Get();
	guilds[member.guild.id] ??= {};
	guilds[member.guild.id][member.id] = used.inviterId;
	await store.Save();
	return used;
}

/** Call when a member joins, @returns the invite they used, null if it can't be told */
export function RecordInvite(member: GuildMember): Promise<UsedInvite | null> {
	if (member.user.bot) return Promise.resolve(null);

	// one join at a time, two at once would both see the other one's use
	const run = queue.then(() => SaveInviter(member));
	queue = run.catch(() => null);
	return run;
}

type SearchedMember = { member: { user: { id: string; bot?: boolean }; joined_at: string }; inviter_id?: string | null };
type SearchPage = { members?: SearchedMember[]; retry_after?: number };

const PAGE_SIZE = 1000;
const OLDEST_FIRST = 2;
const INDEX_TRIES = 5;

/**
 * Everyone in the server as Discord's member search has them, the only place that says who invited someone already here
 * It isn't in the official docs, so it may stop working
 */
async function SearchMembers(guild: Guild): Promise<SearchedMember[]> {
	const found = new Map<string, SearchedMember>();
	let after: { user_id: string; guild_joined_at: number } | undefined;
	let notReady = 0;

	while (notReady < INDEX_TRIES) {
		const body = { limit: PAGE_SIZE, sort: OLDEST_FIRST, after };
		const page = (await guild.client.rest.post(`/guilds/${guild.id}/members-search`, { body })) as SearchPage;
		// discord answers without members while it is still building its index
		if (!page.members) {
			notReady++;
			await new Promise((resolve) => setTimeout(resolve, (page.retry_after || 5) * 1000));
			continue;
		}

		const known = found.size;
		for (const entry of page.members) found.set(entry.member.user.id, entry);
		const last = page.members.at(-1);
		if (!last || found.size === known) return [...found.values()];
		after = { user_id: last.member.user.id, guild_joined_at: Date.parse(last.member.joined_at) };
	}
	throw new Error("Discord's member search never got ready");
}

/**
 * Saves who invited the people who joined before the bot kept track
 * Only once per server, so what someone has had deleted doesn't come back
 */
export async function ImportOldInvites(guild: Guild): Promise<void> {
	const data = await store.Get();
	if (data.imported.includes(guild.id)) return;

	const members = await SearchMembers(guild);
	const here = new Set(members.map(({ member }) => member.user.id));
	data.guilds[guild.id] ??= {};
	const invites = data.guilds[guild.id];
	let added = 0;
	for (const { member, inviter_id } of members) {
		const { id, bot } = member.user;
		// an inviter who left has had their data deleted
		if (bot || invites[id] || !inviter_id || inviter_id === id || !here.has(inviter_id)) continue;
		invites[id] = inviter_id;
		added++;
	}

	data.imported.push(guild.id);
	await store.Save();
	console.log(`Imported who invited ${added} of ${members.length} members in ${guild.name}.`);
}

async function InvitesOf(guildId: string): Promise<Record<string, string>> {
	return (await store.Get()).guilds[guildId] ?? {};
}

/** Who invited someone and who they have invited themselves, of the people still saved */
export async function GetInvites(guildId: string, userId: string): Promise<{ invitedBy: string | null; invited: string[] }> {
	const invites = await InvitesOf(guildId);
	return { invitedBy: invites[userId] ?? null, invited: Object.keys(invites).filter((member) => invites[member] === userId) };
}

/** Everyone who has invited someone, the most first */
export async function InviteLeaderboard(guildId: string): Promise<{ userId: string; count: number }[]> {
	const counts = new Map<string, number>();
	for (const inviter of Object.values(await InvitesOf(guildId))) counts.set(inviter, (counts.get(inviter) ?? 0) + 1);

	return [...counts].map(([userId, count]) => ({ userId, count })).sort((a, b) => b.count - a.count);
}

export async function RemoveUserInvites(guildId: string, userId: string): Promise<void> {
	const { guilds } = await store.Get();
	const invites = guilds[guildId];
	if (!invites) return;

	const theirs = Object.keys(invites).filter((member) => member === userId || invites[member] === userId);
	if (theirs.length === 0) return;
	for (const member of theirs) delete invites[member];
	await store.Save();
}
