import type { Client } from "discord.js";
import { EmbedBuilder } from "discord.js";
import { DAY_MS, HOUR_MS } from "../utils/duration.js";
import { COLORS } from "../utils/embeds.js";
import { Cut, DiscordTime, TimeAndLeft } from "../utils/format.js";
import { SendDirectMessage } from "../utils/modDm.js";
import type { PersonalItem } from "./personalList.js";
import { CreatePersonalList } from "./personalList.js";

const DEADLINE_COLOR = COLORS.orange;
const KEEP_PASSED_MS = DAY_MS;

type Deadline = PersonalItem & { remindAt: number | null };

const CHOICE_DATE = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Stockholm", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function DescribeDeadline({ dueAt, text }: Deadline): string {
	const timeLeft = dueAt - Date.now();
	const passed = timeLeft <= 0;
	const icon = passed ? "⚠️" : timeLeft < DAY_MS ? "🔥" : "📌";
	return `${icon} **${Cut(text, 80)}**\n-# ${DiscordTime(dueAt)} · ${passed ? "passed " : ""}${DiscordTime(dueAt, "R")}`;
}

export const Deadlines = CreatePersonalList<Deadline>("deadlines", (deadline) => `${CHOICE_DATE.format(deadline.dueAt)} · ${deadline.text}`, {
	title: "Your deadlines",
	color: DEADLINE_COLOR,
	empty: "You have no deadlines. Add one with `/deadline add`.",
	buttonLabel: "Done",
	describe: DescribeDeadline,
});

const PickRemindTime = (dueAt: number): number | null => [dueAt - DAY_MS, dueAt - HOUR_MS].find((time) => time > Date.now()) ?? null;

export const AddDeadline = (deadline: Pick<Deadline, "userId" | "guildId" | "text" | "dueAt">): Promise<Deadline | Problem> =>
	Deadlines.Add({ ...deadline, remindAt: PickRemindTime(deadline.dueAt) }, "mark one as done with `/deadline done`");

export async function RunDeadlineTick(client: Client): Promise<void> {
	const now = Date.now();
	await Deadlines.TakeOut(({ dueAt }) => dueAt + KEEP_PASSED_MS <= now);

	const due = (await Deadlines.All()).filter(({ remindAt }) => remindAt !== null && remindAt <= now);
	if (due.length === 0) return;

	// marked first, so a slow DM can't make the next tick send it twice
	for (const deadline of due) deadline.remindAt = null;
	await Deadlines.Save();

	for (const deadline of due) {
		const embed = new EmbedBuilder()
			.setColor(DEADLINE_COLOR)
			.setTitle("⏳ Deadline coming up")
			.setDescription(`**${deadline.text}**\nDue ${TimeAndLeft(deadline.dueAt)}`)
			.setFooter({ text: "/deadline done removes it from your list" });

		// a DM that can't be delivered is skipped, the list still shows the deadline
		const user = await client.users.fetch(deadline.userId).catch(() => null);
		if (user) await SendDirectMessage(user, embed);
	}
}
