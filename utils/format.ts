/** R "in 2 days", D "5 December 2026", f "5 December 2026 14:00", t "14:00" */
export type TimeStyle = "R" | "D" | "d" | "f" | "F" | "t" | "T";

export const DiscordTime = (ms: number, style: TimeStyle = "f"): string => `<t:${Math.floor(ms / 1000)}:${style}>`;

export const TimeAndLeft = (ms: number, style: TimeStyle = "f"): string => `${DiscordTime(ms, style)} (${DiscordTime(ms, "R")})`;

export const Cut = (text: string, length: number): string => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

export const MessageLink = (guildId: string, channelId: string, messageId: string): string => `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;

export const Mentions = (userIds: string[], separator = ", "): string => userIds.map((id) => `<@${id}>`).join(separator);

export const HexColor = (color: number): string => `#${color.toString(16).padStart(6, "0").toUpperCase()}`;

export const Plural = (count: number, word: string, plural = `${word}s`): string => `${count} ${count === 1 ? word : plural}`;

export function GroupBySize<T>(items: T[], sizeOf: (item: T) => number, maxSize: number, maxCount = Infinity): T[][] {
	const groups: T[][] = [];
	let size = 0;
	for (const item of items) {
		const group = groups.at(-1);
		if (group && group.length < maxCount && size + sizeOf(item) <= maxSize) {
			group.push(item);
			size += sizeOf(item);
		} else {
			groups.push([item]);
			size = sizeOf(item);
		}
	}
	return groups;
}

export const JoinInChunks = (texts: string[], maxLength: number, separator = " ", maxCount = Infinity): string[] =>
	GroupBySize(texts, (text) => text.length + separator.length, maxLength + separator.length, maxCount).map((group) => group.join(separator));

export const SplitList = (text: string, separator = "\n"): string[] =>
	text
		.split(separator)
		.map((part) => part.trim())
		.filter(Boolean);

export const JoinWithAnd = (items: string[]): string => new Intl.ListFormat("en-GB", { type: "conjunction" }).format(items);
