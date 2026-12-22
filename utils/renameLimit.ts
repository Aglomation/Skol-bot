import { DiscordTime } from "./format.js";
import { RateLimit } from "./rateLimit.js";

// Discord allows 2 name changes per channel every 10 minutes, a third one waits for minutes without an answer
// So the renames are counted here and a third one is refused with how long to wait
const renames = RateLimit(10 * 60 * 1000, 2);

/**
 * @returns a "<t:..:R>" time for when the channel can be renamed again, or null if it can be renamed now
 */
export function RenameBlockedUntil(channelId: string): string | null {
	const freeAt = renames.FreeAt(channelId);
	return freeAt === null ? null : DiscordTime(freeAt, "R");
}

/** Call after a rename went through */
export const NoteRename = (channelId: string): void => renames.Use(channelId);
