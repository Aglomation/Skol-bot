import { randomUUID } from "node:crypto";
import type { Client } from "discord.js";
import { EmbedBuilder } from "discord.js";
import { Cut, DiscordTime } from "../utils/format.js";
import { CreateJsonStore } from "../utils/jsonStore.js";

// Deadlines are kept in cache/deadlines.json: a countdown list for school work, with a DM before each one
// /deadline makes them, the repeating task sends the DMs and clears old ones, /privacy can show and delete them

export const DEADLINE_COLOR = 0xe67e22;
export const MAX_DEADLINES_PER_USER = 25;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
// a deadline that has passed stays in the list this long, then it's gone
const KEEP_AFTER_MS = DAY_MS;

export type Deadline = {
	id: string;
	userId: string;
	guildId: string;
	text: string;
	createdAt: number;
	dueAt: number;
	/** When the DM is sent, null if it was sent or there was no time for one */
	remindAt: number | null;
};

const store = CreateJsonStore<{ deadlines: Deadline[] }>("./cache/deadlines.json", () => ({ deadlines: [] }));

/** A day before, or an hour before if it's sooner than that. Null if even that has passed */
export function PickRemindTime(dueAt: number, now = Date.now()): number | null {
	if (dueAt - DAY_MS > now) return dueAt - DAY_MS;
	if (dueAt - HOUR_MS > now) return dueAt - HOUR_MS;
	return null;
}

/** A person's deadlines in a server, the next one first */
export async function GetDeadlines(guildId: string, userId: string): Promise<Deadline[]> {
	const { deadlines } = await store.Get();
	return deadlines.filter((deadline) => deadline.guildId === guildId && deadline.userId === userId).sort((a, b) => a.dueAt - b.dueAt);
}

/**
 * Saves a new deadline
 * @returns The deadline, or why it couldn't be added
 */
export async function AddDeadline(deadline: Pick<Deadline, "userId" | "guildId" | "text" | "dueAt">): Promise<Deadline | string> {
	if ((await GetDeadlines(deadline.guildId, deadline.userId)).length >= MAX_DEADLINES_PER_USER) {
		return `You already have ${MAX_DEADLINES_PER_USER} deadlines, mark one as done with \`/deadline done\` first.`;
	}

	const now = Date.now();
	const saved: Deadline = { ...deadline, id: randomUUID().slice(0, 8), createdAt: now, remindAt: PickRemindTime(deadline.dueAt, now) };
	const data = await store.Get();
	data.deadlines.push(saved);
	await store.Save();
	return saved;
}

/**
 * Removes one of a person's deadlines, nobody can remove someone else's
 * @returns The removed deadline, null if they have none with that id
 */
export async function RemoveDeadline(guildId: string, userId: string, id: string): Promise<Deadline | null> {
	const data = await store.Get();
	const index = data.deadlines.findIndex((deadline) => deadline.id === id && deadline.guildId === guildId && deadline.userId === userId);
	if (index === -1) return null;

	const [removed] = data.deadlines.splice(index, 1);
	await store.Save();
	return removed;
}

/** For /privacy deleteme */
export async function RemoveUserDeadlines(guildId: string, userId: string): Promise<void> {
	const data = await store.Get();
	const kept = data.deadlines.filter((deadline) => !(deadline.guildId === guildId && deadline.userId === userId));
	if (kept.length === data.deadlines.length) return;

	data.deadlines = kept;
	await store.Save();
}

/** The list in /deadline done, what you type filters on the text */
export async function GetDeadlineChoices(guildId: string, userId: string, typed: string): Promise<{ name: string; value: string }[]> {
	const search = typed.toLowerCase();
	const date = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Stockholm", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
	return (await GetDeadlines(guildId, userId))
		.filter((deadline) => deadline.text.toLowerCase().includes(search))
		.slice(0, 25)
		.map((deadline) => ({ name: Cut(`${date.format(deadline.dueAt)} · ${deadline.text}`, 100), value: deadline.id }));
}

/** One line of the list: when, how long left, and what */
export function FormatDeadline(deadline: Deadline, now = Date.now()): string {
	const passed = deadline.dueAt <= now;
	const soon = !passed && deadline.dueAt - now < DAY_MS;
	const icon = passed ? "⚠️" : soon ? "🔥" : "📌";
	return `${icon} **${Cut(deadline.text, 80)}**\n-# ${DiscordTime(deadline.dueAt, "f")} · ${passed ? "passed " : ""}${DiscordTime(deadline.dueAt, "R")}`;
}

/**
 * Sends the DMs before the deadlines, and removes the ones that passed more than a day ago
 * A DM that can't be delivered is skipped, there's no channel to fall back on and the list still shows it
 */
export async function RunDeadlineTick(client: Client): Promise<void> {
	const data = await store.Get();
	const now = Date.now();

	const before = data.deadlines.length;
	data.deadlines = data.deadlines.filter((deadline) => deadline.dueAt + KEEP_AFTER_MS > now);
	const due = data.deadlines.filter((deadline) => deadline.remindAt !== null && deadline.remindAt <= now);
	// marked first, so a slow DM can't make the next tick send it twice
	for (const deadline of due) deadline.remindAt = null;
	if (due.length > 0 || data.deadlines.length !== before) await store.Save();

	for (const deadline of due) {
		const embed = new EmbedBuilder()
			.setColor(DEADLINE_COLOR)
			.setTitle("⏳ Deadline coming up")
			.setDescription(`**${deadline.text}**\nDue ${DiscordTime(deadline.dueAt, "f")} (${DiscordTime(deadline.dueAt, "R")})`)
			.setFooter({ text: "/deadline done removes it from your list" });

		const user = await client.users.fetch(deadline.userId).catch(() => null);
		await user?.send({ embeds: [embed] }).catch(() => null);
	}
}
