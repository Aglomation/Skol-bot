/** How discord shows a time: R "in 2 days", D "5 December 2026", f "5 December 2026 14:00", t "14:00" */
export type TimeStyle = "R" | "D" | "d" | "f" | "F" | "t" | "T";

/** A time every member sees in their own time zone and language, like <t:1700000000:R> */
export const DiscordTime = (ms: number, style: TimeStyle = "f"): string => `<t:${Math.floor(ms / 1000)}:${style}>`;

/** Cuts a text to a length, with … at the end when something was cut */
export const Cut = (text: string, length: number): string => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

// what the bot calls itself to the websites it reads, so they know who to block if it causes trouble
export const USER_AGENT = "skol-discord-bot/1.0";

export const MessageLink = (guildId: string, channelId: string, messageId: string): string => `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;

/** "1 vote", "3 votes" */
export const Plural = (count: number, word: string, plural = `${word}s`): string => `${count} ${count === 1 ? word : plural}`;

/** "A, B and C" */
export const JoinWithAnd = (items: string[]): string => new Intl.ListFormat("en-GB", { type: "conjunction" }).format(items);
