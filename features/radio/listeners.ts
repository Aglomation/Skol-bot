import { CreateJsonStore } from "../../utils/jsonStore.js";

type RadioListener = {
	favorites: { id: string; name: string }[];
	progress: Record<string, number>;
	finished: string[];
};

const MIN_SAVED_SECONDS = 30;
const FINISHED_LEFT_SECONDS = 60;

const store = CreateJsonStore<Record<string, RadioListener>>("./cache/radioListeners.json", () => ({}));
const Key = (guildId: string, userId: string) => `${guildId}:${userId}`;
const NewListener = (): RadioListener => ({ favorites: [], progress: {}, finished: [] });

export async function GetListener(guildId: string, userId: string): Promise<RadioListener> {
	return (await GetListenerData(guildId, userId)) ?? NewListener();
}

export async function GetListenerData(guildId: string, userId: string): Promise<RadioListener | null> {
	return (await store.Get())[Key(guildId, userId)] ?? null;
}

async function Update(guildId: string, userId: string, change: (listener: RadioListener) => void): Promise<void> {
	const all = await store.Get();
	const listener = all[Key(guildId, userId)] ?? NewListener();
	change(listener);

	const empty = listener.favorites.length === 0 && Object.keys(listener.progress).length === 0 && listener.finished.length === 0;
	if (empty) delete all[Key(guildId, userId)];
	else all[Key(guildId, userId)] = listener;
	await store.Save();
}

export async function ToggleFavorite(guildId: string, userId: string, source: { id: string; name: string }): Promise<boolean> {
	let added = false;
	await Update(guildId, userId, (listener) => {
		const index = listener.favorites.findIndex((favorite) => favorite.id === source.id);
		if (index >= 0) {
			listener.favorites.splice(index, 1);
		} else {
			added = true;
			listener.favorites.unshift({ id: source.id, name: source.name });
		}
	});
	return added;
}

export async function SaveProgress(guildId: string, userId: string, episodeId: string, seconds: number, durationSeconds: number): Promise<void> {
	await Update(guildId, userId, (listener) => {
		delete listener.progress[episodeId];

		if (seconds >= durationSeconds - FINISHED_LEFT_SECONDS) {
			if (!listener.finished.includes(episodeId)) listener.finished.push(episodeId);
		} else if (seconds >= MIN_SAVED_SECONDS) {
			listener.progress[episodeId] = Math.floor(seconds);
		}
	});
}

export async function DeleteListener(guildId: string, userId: string): Promise<void> {
	const all = await store.Get();
	if (!(Key(guildId, userId) in all)) return;
	delete all[Key(guildId, userId)];
	await store.Save();
}
