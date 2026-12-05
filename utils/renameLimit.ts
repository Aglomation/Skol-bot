// Discord allows 2 name changes per channel every 10 minutes, a third one waits for minutes without an answer
// So the renames are counted here and a third one is refused with how long to wait
const RENAMES_ALLOWED = 2;
const WINDOW_MS = 10 * 60 * 1000;
const renames = new Map<string, number[]>();

function RecentRenames(channelId: string): number[] {
	const recent = (renames.get(channelId) ?? []).filter((time) => Date.now() - time < WINDOW_MS);
	if (recent.length > 0) renames.set(channelId, recent);
	else renames.delete(channelId);
	return recent;
}

/**
 * @returns a "<t:..:R>" time for when the channel can be renamed again, or null if it can be renamed now
 */
export function RenameBlockedUntil(channelId: string): string | null {
	const recent = RecentRenames(channelId);
	if (recent.length < RENAMES_ALLOWED) return null;
	return `<t:${Math.ceil((recent[0] + WINDOW_MS) / 1000)}:R>`;
}

/** Call after a rename went through */
export function NoteRename(channelId: string): void {
	renames.set(channelId, [...RecentRenames(channelId), Date.now()]);
}
