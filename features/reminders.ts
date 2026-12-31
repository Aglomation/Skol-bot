import type { Client } from "discord.js";
import { EmbedBuilder } from "discord.js";
import { Succeeded } from "../utils/async.js";
import { FetchMessageChannel } from "../utils/channels.js";
import { MINUTE_MS, RoughDuration } from "../utils/duration.js";
import { COLORS } from "../utils/embeds.js";
import { Cut, DiscordTime } from "../utils/format.js";
import { SendDirectMessage } from "../utils/modDm.js";
import { SendPermission } from "../utils/permissions.js";
import { BLOCKED_WORD_TEXT, FindBlockedWord } from "./automod.js";
import type { PersonalItem } from "./personalList.js";
import { CreatePersonalList } from "./personalList.js";

export const REMINDER_COLOR = COLORS.warning;

type Reminder = PersonalItem & { channelId: string; failedTries?: number };

const MAX_SEND_TRIES = 3;
const RETRY_AFTER_MS = 5 * MINUTE_MS;

export const Reminders = CreatePersonalList<Reminder>("reminders", (reminder) => `in ${RoughDuration(reminder.dueAt - Date.now())} · ${reminder.text}`, {
	title: "⏰ Your reminders",
	color: REMINDER_COLOR,
	empty: "You have no reminders. Set one with `/remind me`.",
	buttonLabel: "Remove",
	describe: ({ text, dueAt }) => `**${Cut(text, 120)}**\n-# ${DiscordTime(dueAt)} · ${DiscordTime(dueAt, "R")}`,
});

export async function AddReminder(reminder: Omit<Reminder, "id" | "createdAt">): Promise<Reminder | Problem> {
	// with DMs closed the text is posted in the channel
	if (await FindBlockedWord(reminder.guildId, reminder.text)) return BLOCKED_WORD_TEXT;
	return Reminders.Add(reminder, "delete one with `/remind delete`");
}

export function BuildReminderEmbed(reminder: Reminder): EmbedBuilder {
	return new EmbedBuilder()
		.setColor(REMINDER_COLOR)
		.setTitle("⏰ Reminder")
		.setDescription(`${reminder.text}\n-# Set ${DiscordTime(reminder.createdAt, "R")} in <#${reminder.channelId}>`);
}

async function Deliver(client: Client, reminder: Reminder): Promise<boolean> {
	const embed = BuildReminderEmbed(reminder);

	const user = await client.users.fetch(reminder.userId).catch(() => null);
	if (user && (await SendDirectMessage(user, embed))) return true;

	const channel = await FetchMessageChannel(client, reminder.channelId).catch(() => null);
	if (!channel?.isSendable()) return false;

	// the bot mustn't post for someone who can't write there themselves anymore
	const member = await channel.guild.members.fetch(reminder.userId).catch(() => null);
	if (!member || member.isCommunicationDisabled() || !channel.permissionsFor(member).has(SendPermission(channel))) return false;

	return Succeeded(channel.send({ content: `<@${reminder.userId}>`, embeds: [embed], allowedMentions: { users: [reminder.userId] } }));
}

export async function RunReminderTick(client: Client): Promise<void> {
	const now = Date.now();

	// taken off the list before they are sent, so a slow send can't make the next tick send them twice
	for (const reminder of await Reminders.TakeOut(({ dueAt }) => dueAt <= now)) {
		if (await Deliver(client, reminder)) continue;

		const failedTries = (reminder.failedTries ?? 0) + 1;
		if (failedTries < MAX_SEND_TRIES) await Reminders.Put({ ...reminder, failedTries, dueAt: Date.now() + RETRY_AFTER_MS });
	}
}
