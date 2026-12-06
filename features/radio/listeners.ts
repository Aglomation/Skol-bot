import { CreateJsonStore } from "../../utils/jsonStore.js";

/**
 * What the radio remembers for a member: favourite stations, where they stopped in an episode, and the episodes they finished
 * Kept per server and member, it goes away with /privacy deleteme
 */
export type RadioListener = {
	favorites: { id: string; name: string }[];
	progress: Record<string, number>;
	finished: string[];
};

const MAX_FAVORITES = 25;
const MAX_PROGRESS = 50;
const MAX_FINISHED = 300;
// a few seconds in isn't worth remembering, and the very end counts as finished
const MIN_SAVED_SECONDS = 30;
const FINISHED_LEFT_SECONDS = 60;

const store = CreateJsonStore<Record<string, RadioListener>>("./cache/radioListeners.json", () => ({}));
const Key = (guildId: string, userId: string) => `${guildId}:${userId}`;

export async function GetListener(guildId: string, userId: string): Promise<RadioListener> {
	return (await store.Get())[Key(guildId, userId)] ?? { favorites: [], progress: {}, finished: [] };
}

/** The saved data of a member, null if there is none (for /privacy mydata) */
export async function GetListenerData(guildId: string, userId: string): Promise<RadioListener | null> {
	return (await store.Get())[Key(guildId, userId)] ?? null;
}

async function Update(guildId: string, userId: string, change: (listener: RadioListener) => void): Promise<void> {
	const all = await store.Get();
	const listener = all[Key(guildId, userId)] ?? { favorites: [], progress: {}, finished: [] };
	change(listener);

	const empty = listener.favorites.length === 0 && Object.keys(listener.progress).length === 0 && listener.finished.length === 0;
	if (empty) delete all[Key(guildId, userId)];
	else all[Key(guildId, userId)] = listener;
	await store.Save();
}

/** @returns true if it is a favourite now, false if it was removed */
export async function ToggleFavorite(guildId: string, userId: string, source: { id: string; name: string }): Promise<boolean> {
	let added = false;
	await Update(guildId, userId, (listener) => {
		const index = listener.favorites.findIndex((favorite) => favorite.id === source.id);
		if (index >= 0) {
			listener.favorites.splice(index, 1);
		} else {
			added = true;
			listener.favorites = [{ id: source.id, name: source.name }, ...listener.favorites].slice(0, MAX_FAVORITES);
		}
	});
	return added;
}

/**
 * Remembers where someone stopped in an episode, the end of it counts as finished instead
 * The newest ones are kept, an old half-listened episode is forgotten first
 */
export async function SaveProgress(guildId: string, userId: string, episodeId: string, seconds: number, durationSeconds: number): Promise<void> {
	await Update(guildId, userId, (listener) => {
		delete listener.progress[episodeId];

		if (seconds >= durationSeconds - FINISHED_LEFT_SECONDS) {
			listener.finished = [episodeId, ...listener.finished.filter((id) => id !== episodeId)].slice(0, MAX_FINISHED);
		} else if (seconds >= MIN_SAVED_SECONDS) {
			listener.progress = Object.fromEntries([[episodeId, Math.floor(seconds)], ...Object.entries(listener.progress)].slice(0, MAX_PROGRESS));
		}
	});
}

export async function DeleteListener(guildId: string, userId: string): Promise<void> {
	const all = await store.Get();
	if (!(Key(guildId, userId) in all)) return;
	delete all[Key(guildId, userId)];
	await store.Save();
}
