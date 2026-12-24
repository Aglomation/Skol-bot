import type { Message, TextChannel, User } from "discord.js";
import { AttachmentBuilder } from "discord.js";
import { FetchRecentMessages, MAX_FETCHED_MESSAGES } from "../../utils/purgeMessages.js";
import { GetTicketOwner } from "./ticket.js";

const Time = (timestamp: number): string => new Date(timestamp).toLocaleString("sv-SE", { timeZone: "Europe/Stockholm" });

const DescribeMessage = ({ createdTimestamp, author, content, embeds, attachments }: Message): string[] => [
	`[${Time(createdTimestamp)}] ${author.username} (${author.id}): ${content}`,
	...embeds.filter(({ title, description }) => title || description).map(({ title, description }) => `  [embed] ${title ?? ""} ${description ?? ""}`.trimEnd()),
	...attachments.map(({ name, url }) => `  [attachment] ${name}: ${url}`),
];

export async function BuildTranscriptFile(channel: TextChannel, by: User, label: string): Promise<AttachmentBuilder> {
	const messages = (await FetchRecentMessages(channel)).reverse();
	const lines = [
		`Ticket: ${channel.name}`,
		`Owner: ${GetTicketOwner(channel)}`,
		`${label}: ${by.username} (${by.id}) at ${Time(Date.now())}`,
		...(messages.length < MAX_FETCHED_MESSAGES ? [] : [`The ${messages.length} newest messages are in here, older ones are left out.`]),
		"",
		...messages.flatMap(DescribeMessage),
	];
	return new AttachmentBuilder(Buffer.from(lines.join("\n"), "utf-8"), { name: `${channel.name}.txt` });
}
