import { randomUUID } from "node:crypto";
import type { Client } from "discord.js";
import { EmbedBuilder } from "discord.js";
import { FormatDuration } from "../utils/duration.js";
import { COLORS } from "../utils/embeds.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { DiscordTime } from "../utils/format.js";

// Reminders are kept in cache/reminders.json, so a restart (or a bot that was off when one was due) loses nothing
// /remind makes them, the repeating task sends them, and /privacy can show and delete them

export const REMINDER_COLOR = COLORS.warning;
export const MAX_REMINDERS_PER_USER = 25;
export const MAX_REMINDER_DELAY_MS = 365 * 24 * 60 * 60 * 1000;

export type Reminder = {
	id: string;
	userId: string;
	guildId: string;
	// where it was made, the reminder goes there if the DM can't be delivered
	channelId: string;
	text: string;
	createdAt: number;
	dueAt: number;
	// how many times sending it failed, discord being down for a moment shouldn't lose it
	failedTries?: number;
};

const MAX_SEND_TRIES = 3;
const RETRY_AFTER_MS = 5 * 60 * 1000;

const store = CreateJsonStore<{ reminders: Reminder[] }>("./cache/reminders.json", () => ({ reminders: [] }));

/** A person's reminders in a server, the next one first */
export async function GetReminders(guildId: string, userId: string): Promise<Reminder[]> {
	const { reminders } = await store.Get();
	return reminders.filter((reminder) => reminder.guildId === guildId && reminder.userId === userId).sort((a, b) => a.dueAt - b.dueAt);
}

/**
 * Saves a new reminder
 * @returns The reminder, or why it couldn't be made
 */
export async function AddReminder(reminder: Omit<Reminder, "id" | "createdAt">): Promise<Reminder | string> {
	if ((await GetReminders(reminder.guildId, reminder.userId)).length >= MAX_REMINDERS_PER_USER) {
		return `You already have ${MAX_REMINDERS_PER_USER} reminders, delete one with \`/remind delete\` first.`;
	}

	const saved: Reminder = { ...reminder, id: randomUUID().slice(0, 8), createdAt: Date.now() };
	const data = await store.Get();
	data.reminders.push(saved);
	await store.Save();
	return saved;
}

/**
 * Deletes one of a person's reminders, nobody can delete someone else's
 * @returns The deleted reminder, null if they have none with that id
 */
export async function DeleteReminder(guildId: string, userId: string, id: string): Promise<Reminder | null> {
	const data = await store.Get();
	const index = data.reminders.findIndex((reminder) => reminder.id === id && reminder.guildId === guildId && reminder.userId === userId);
	if (index === -1) return null;

	const [deleted] = data.reminders.splice(index, 1);
	await store.Save();
	return deleted;
}

/** For /privacy deleteme */
export async function RemoveUserReminders(guildId: string, userId: string): Promise<void> {
	const data = await store.Get();
	const kept = data.reminders.filter((reminder) => !(reminder.guildId === guildId && reminder.userId === userId));
	if (kept.length === data.reminders.length) return;

	data.reminders = kept;
	await store.Save();
}

/** The list in /remind delete, what you type filters on the text */
export async function GetReminderChoices(guildId: string, userId: string, typed: string): Promise<{ name: string; value: string }[]> {
	const search = typed.toLowerCase();
	return (await GetReminders(guildId, userId))
		.filter((reminder) => reminder.text.toLowerCase().includes(search))
		.slice(0, 25)
		.map((reminder) => ({
			name: `in ${FormatDuration(Math.max(0, reminder.dueAt - Date.now()), "short")} · ${reminder.text}`.slice(0, 100),
			value: reminder.id,
		}));
}

export function BuildReminderEmbed(reminder: Reminder): EmbedBuilder {
	return new EmbedBuilder()
		.setColor(REMINDER_COLOR)
		.setTitle("⏰ Reminder")
		.setDescription(`${reminder.text}\n-# Set ${DiscordTime(reminder.createdAt, "R")} in <#${reminder.channelId}>`);
}

/**
 * Sends a reminder, as a DM and in the channel it was made in if DMs are closed
 * @returns false if it couldn't be delivered anywhere
 */
async function Deliver(client: Client, reminder: Reminder): Promise<boolean> {
	const embed = BuildReminderEmbed(reminder);

	const user = await client.users.fetch(reminder.userId).catch(() => null);
	if (await user?.send({ embeds: [embed] }).then(() => true, () => false)) return true;

	const channel = await client.channels.fetch(reminder.channelId).catch(() => null);
	if (!channel?.isSendable()) return false;

	return await channel
		.send({ content: `<@${reminder.userId}>`, embeds: [embed], allowedMentions: { users: [reminder.userId] } })
		.then(() => true, () => false);
}

/**
 * Sends the reminders that are due, it also runs when the bot starts for the ones that were due while it was off
 * They are taken out of the file before they are sent, so a slow send can't make the next tick send them twice
 */
export async function RunReminderTick(client: Client): Promise<void> {
	const data = await store.Get();
	const now = Date.now();
	const due = data.reminders.filter((reminder) => reminder.dueAt <= now);
	if (due.length === 0) return;

	data.reminders = data.reminders.filter((reminder) => reminder.dueAt > now);
	await store.Save();

	let retrying = false;
	for (const reminder of due) {
		if (await Deliver(client, reminder)) continue;

		const failedTries = (reminder.failedTries ?? 0) + 1;
		if (failedTries >= MAX_SEND_TRIES) {
			console.warn(`Could not deliver reminder ${reminder.id} after ${failedTries} tries, the DM and the channel both failed.`);
			continue;
		}
		data.reminders.push({ ...reminder, failedTries, dueAt: Date.now() + RETRY_AFTER_MS });
		retrying = true;
	}
	if (retrying) await store.Save();
}
