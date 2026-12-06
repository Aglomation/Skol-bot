import axios from "axios";
import { SafeError } from "../../utils/errorText.js";
import { CreateJsonStore } from "../../utils/jsonStore.js";
import { FindNetworkStation } from "./stations.js";
import { USER_AGENT } from "../../utils/format.js";

/**
 * Something the radio can play:
 * sr is a live channel of Sveriges Radio, web any other station, episode an SR episode (documentaries)
 * A web station comes from Bauer or ILikeRadio (their own APIs), the saved list, or radio-browser.info
 */
export type RadioSource =
	| { kind: "sr"; id: string; name: string; image: string | null; streamUrl: string; channelId: number }
	| { kind: "web"; id: string; name: string; image: string | null; streamUrl: string; country: string; provider: "radiobrowser" | "bauer" | "khz" | "saved" }
	| {
			kind: "episode";
			id: string;
			name: string;
			image: string | null;
			streamUrl: string;
			program: string;
			description: string;
			pageUrl: string;
			durationSeconds: number;
			publishedAt: number;
	  };

export type EpisodeSource = Extract<RadioSource, { kind: "episode" }>;
export type WebSource = Extract<RadioSource, { kind: "web" }>;
type SrChannel = Extract<RadioSource, { kind: "sr" }>;

// the documentary programs of SR, the ids are the program ids of their API
const DOCUMENTARY_PROGRAMS = [909, 4112, 2519, 3103];

const SR_API = "https://api.sr.se/api/v2";
// radio-browser asks clients to say who they are, without anything personal
const RADIO_BROWSER = "https://all.api.radio-browser.info/json";
const HEADERS = { "User-Agent": USER_AGENT };

const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;
const MAX_DESCRIPTION_LENGTH = 300;
const EPISODE_PAGE_SIZE = 500;
// autocomplete has 3 seconds to answer, so it only waits a short while for radio-browser
const SEARCH_WAIT_MS = 600;
// the search itself may take longer, its answer is cached for the next keystroke
const SEARCH_TIMEOUT_MS = 5000;

type Catalog = { fetchedAt: number; channels: SrChannel[]; episodes: EpisodeSource[] };
const catalogStore = CreateJsonStore<Catalog>("./cache/radioCatalog.json", () => ({ fetchedAt: 0, channels: [], episodes: [] }));

/** SR writes dates as "/Date(1797170880000)/" */
const SrDate = (text: string | undefined): number => Number(/\d+/.exec(text ?? "")?.[0] ?? 0);

type SrApiChannel = { id: number; name: string; image?: string; liveaudio?: { url?: string } };
type SrApiEpisode = {
	id: number;
	title: string;
	description?: string;
	url: string;
	imageurl?: string;
	publishdateutc?: string;
	program: { name: string };
	listenpodfile?: { url?: string; duration?: number; availablefromutc?: string };
	downloadpodfile?: { url?: string; duration?: number; availablefromutc?: string };
};

async function FetchSrChannels(): Promise<SrChannel[]> {
	const response = await axios.get<{ channels: SrApiChannel[] }>(`${SR_API}/channels`, {
		params: { format: "json", pagination: false },
		headers: HEADERS,
		timeout: 15000,
	});

	return response.data.channels
		.filter((channel) => channel.liveaudio?.url)
		.map((channel) => ({
			kind: "sr",
			id: `sr:${channel.id}`,
			name: channel.name,
			image: channel.image ?? null,
			streamUrl: channel.liveaudio?.url as string,
			channelId: channel.id,
		}));
}

/** All episodes of a program that can still be listened to, page by page */
async function FetchEpisodes(programId: number): Promise<EpisodeSource[]> {
	const episodes: EpisodeSource[] = [];

	for (let page = 1; ; page++) {
		const response = await axios.get<{ episodes: SrApiEpisode[]; pagination: { nextpage?: string } }>(`${SR_API}/episodes/index`, {
			params: { programid: programId, format: "json", size: EPISODE_PAGE_SIZE, page },
			headers: HEADERS,
			timeout: 30000,
		});

		for (const episode of response.data.episodes) {
			const file = episode.listenpodfile?.url ? episode.listenpodfile : episode.downloadpodfile;
			if (!file?.url || !file.duration) continue;

			episodes.push({
				kind: "episode",
				id: `ep:${episode.id}`,
				name: episode.title,
				image: episode.imageurl ?? null,
				streamUrl: file.url,
				program: episode.program.name,
				description: (episode.description ?? "").slice(0, MAX_DESCRIPTION_LENGTH),
				pageUrl: episode.url,
				durationSeconds: file.duration,
				// a rerun has the date it airs again, the file is out already and that is what "new" means here
				publishedAt: Math.min(SrDate(episode.publishdateutc) || Infinity, SrDate(file.availablefromutc) || Infinity) || 0,
			});
		}

		if (!response.data.pagination.nextpage) return episodes;
	}
}

/**
 * Reads the SR channels and documentaries again, at most once a day
 * If SR can't be reached the old list stays, an empty one would be worse
 */
export async function RefreshRadioCatalog(force = false): Promise<void> {
	const catalog = await catalogStore.Get();
	if (!force && Date.now() - catalog.fetchedAt < REFRESH_AFTER_MS) return;

	try {
		const channels = await FetchSrChannels();
		const episodes: EpisodeSource[] = [];
		for (const programId of DOCUMENTARY_PROGRAMS) episodes.push(...(await FetchEpisodes(programId)));

		catalog.channels = channels;
		catalog.episodes = episodes.sort((a, b) => b.publishedAt - a.publishedAt);
		catalog.fetchedAt = Date.now();
		await catalogStore.Save();
	} catch (error) {
		console.error("Could not read the channels and episodes of Sveriges Radio:", SafeError(error));
	}
}

export async function GetSrChannels(): Promise<SrChannel[]> {
	return (await catalogStore.Get()).channels;
}

export async function GetEpisodes(): Promise<EpisodeSource[]> {
	return (await catalogStore.Get()).episodes;
}

// ---- Other stations, from radio-browser.info ----

type RadioBrowserStation = { stationuuid: string; name: string; url_resolved: string; favicon: string; countrycode: string };

const ToWebSource = (station: RadioBrowserStation): WebSource => ({
	kind: "web",
	id: `web:${station.stationuuid}`,
	name: station.name.trim(),
	image: station.favicon || null,
	streamUrl: station.url_resolved,
	country: station.countrycode,
	provider: "radiobrowser",
});

// the same few searches come again and again while someone types
const SEARCH_CACHE_MS = 10 * 60 * 1000;
const searchCache = new Map<string, { at: number; stations: WebSource[] }>();
// a search that is still running, so the same text isn't asked twice at once
const searching = new Map<string, Promise<WebSource[] | null>>();

function CachedSearch(key: string): WebSource[] | null {
	const cached = searchCache.get(key);
	return cached && Date.now() - cached.at < SEARCH_CACHE_MS ? cached.stations : null;
}

/**
 * Without an answer for "rock" yet, the one for "roc" (or "ro", or the Swedish list) is filtered down to "rock"
 * radio-browser matches a part of the name too, so this finds the same stations, only fewer of them
 */
function FromShorterSearch(key: string): WebSource[] {
	for (let length = key.length - 1; length >= 0; length--) {
		const stations = CachedSearch(key.slice(0, length));
		if (stations) return stations.filter((station) => station.name.toLowerCase().includes(key));
	}
	return [];
}

/**
 * Searches the stations of radio-browser.info, the most voted first. Without a search, the Swedish ones
 * It waits a short while, if radio-browser is slower it answers from an earlier search and the real answer is cached when it comes
 * SR is left out since its channels come from SR itself
 */
export async function SearchWebStations(query: string, waitMs = SEARCH_WAIT_MS): Promise<WebSource[]> {
	const key = query.trim().toLowerCase();
	const cached = CachedSearch(key);
	if (cached) return cached;

	const search = searching.get(key) ?? FetchWebStations(key);
	const answer = await Promise.race([search, new Promise<undefined>((resolve) => setTimeout(resolve, waitMs))]);
	// undefined is too slow, null is failed
	return answer ?? FromShorterSearch(key);
}

/** Asks radio-browser and caches the answer, null if it failed */
function FetchWebStations(key: string): Promise<WebSource[] | null> {
	const search = AskRadioBrowser(key).finally(() => searching.delete(key));
	searching.set(key, search);
	return search;
}

async function AskRadioBrowser(key: string): Promise<WebSource[] | null> {
	try {
		const response = await axios.get<RadioBrowserStation[]>(`${RADIO_BROWSER}/stations/search`, {
			params: { ...(key ? { name: key } : { countrycode: "SE" }), order: "votes", reverse: true, limit: 25, hidebroken: true },
			headers: HEADERS,
			timeout: SEARCH_TIMEOUT_MS,
		});

		// many stations are listed once per format (AAC, MP3), the most voted one is kept
		const names = new Set<string>();
		const stations = response.data
			.filter((station) => !/(^|\.)sr\.se\//.test(station.url_resolved))
			.filter((station) => !names.has(station.name.trim().toLowerCase()) && names.add(station.name.trim().toLowerCase()))
			.map(ToWebSource);
		for (const [oldKey, entry] of searchCache) if (Date.now() - entry.at >= SEARCH_CACHE_MS) searchCache.delete(oldKey);
		searchCache.set(key, { at: Date.now(), stations });
		return stations;
	} catch {
		return null;
	}
}

/** Finds a source by the id the autocomplete gave ("sr:132", "web:<uuid>", "ep:<id>", "bauer:SE:mme"...), null if it doesn't exist */
export async function FindSource(id: string): Promise<RadioSource | null> {
	if (/^(bauer|khz|saved):/.test(id)) return FindNetworkStation(id);
	if (id.startsWith("sr:")) return (await GetSrChannels()).find((channel) => channel.id === id) ?? null;
	if (id.startsWith("ep:")) return (await GetEpisodes()).find((episode) => episode.id === id) ?? null;

	if (id.startsWith("web:")) {
		try {
			const response = await axios.get<RadioBrowserStation[]>(`${RADIO_BROWSER}/stations/byuuid/${encodeURIComponent(id.slice(4))}`, {
				headers: HEADERS,
				timeout: 10000,
			});
			return response.data[0] ? ToWebSource(response.data[0]) : null;
		} catch {
			return null;
		}
	}

	return null;
}

// ---- What's playing on SR ----

export type SrNowPlaying = { song: string | null; program: string | null; image: string | null; next: string | null; nextAt: number | null };

type SrSong = { title?: string; artist?: string };
type SrScheduled = { title?: string; starttimeutc?: string; socialimage?: string; program?: { name?: string } };

/** The song and the program on an SR channel right now, null if SR didn't answer */
export async function GetSrNowPlaying(channelId: number): Promise<SrNowPlaying | null> {
	try {
		const [playlist, schedule] = await Promise.all([
			axios.get<{ playlist?: { song?: SrSong } }>(`${SR_API}/playlists/rightnow`, { params: { channelid: channelId, format: "json" }, headers: HEADERS, timeout: 8000 }),
			axios.get<{ channel?: { currentscheduledepisode?: SrScheduled; nextscheduledepisode?: SrScheduled } }>(`${SR_API}/scheduledepisodes/rightnow`, {
				params: { channelid: channelId, format: "json" },
				headers: HEADERS,
				timeout: 8000,
			}),
		]);

		const song = playlist.data.playlist?.song;
		const current = schedule.data.channel?.currentscheduledepisode;
		const next = schedule.data.channel?.nextscheduledepisode;

		return {
			song: song?.title ? (song.artist ? `${song.artist} — ${song.title}` : song.title) : null,
			program: current?.title ?? current?.program?.name ?? null,
			image: current?.socialimage ?? null,
			next: next?.title ?? null,
			nextAt: next?.starttimeutc ? SrDate(next.starttimeutc) : null,
		};
	} catch {
		return null;
	}
}
