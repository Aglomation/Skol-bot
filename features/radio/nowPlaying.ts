import { GetSrNowPlaying } from "./catalog.js";
import type { NowPlaying, PlayedSong, Session } from "./session.js";
import { EMPTY_NOW_PLAYING } from "./session.js";
import { GetStationNowPlaying } from "./stations.js";
import { CleanTitle, GetShoutcastTitle } from "./titles.js";

const MAX_SONGS = 10;

function AddSong(songs: PlayedSong[], title: string, station: string, now = Date.now()): PlayedSong[] {
	if (songs[0]?.title === title && songs[0]?.station === station) return songs;
	return [{ title, station, at: now }, ...songs].slice(0, MAX_SONGS);
}

export function SetNowPlaying(session: Session, nowPlaying: NowPlaying): void {
	session.nowPlaying = nowPlaying;
	if (nowPlaying.title) session.songs = AddSong(session.songs, nowPlaying.title, session.source.name);
}

async function AskStation(session: Session): Promise<NowPlaying | null> {
	const source = session.source;
	if (source.kind === "episode") return null;

	if (source.kind === "sr") {
		const now = await GetSrNowPlaying(source.channelId);
		return now && { title: now.song, program: now.program, image: now.image, next: now.next, nextAt: now.nextAt };
	}

	const now = await GetStationNowPlaying(source);
	if (now) return { ...EMPTY_NOW_PLAYING, title: now.song, program: now.program, image: now.image };
	if (!session.titlesFromServer) return null;
	return { ...EMPTY_NOW_PLAYING, title: CleanTitle(await GetShoutcastTitle(source.streamUrl), source.name) };
}

export async function UpdateNowPlaying(session: Session): Promise<void> {
	const source = session.source;
	const nowPlaying = await AskStation(session);
	// the station can have been switched while it answered
	if (nowPlaying && session.source === source) SetNowPlaying(session, nowPlaying);
}
