import { Wait } from "../../utils/async.js";
import { MAX_CHOICES } from "../../utils/choices.js";
import { DAY_MS, MINUTE_MS } from "../../utils/duration.js";
import { SafeError } from "../../utils/errorText.js";
import { ExpiringMap } from "../../utils/expiringMap.js";
import { Download } from "../../utils/http.js";
import { CreateJsonStore } from "../../utils/jsonStore.js";
import { FindNetworkStation } from "./stations.js";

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

type EpisodeSource = Extract<RadioSource, { kind: "episode" }>;
export type WebSource = Extract<RadioSource, { kind: "web" }>;
type SrChannel = Extract<RadioSource, { kind: "sr" }>;
export type LiveSource = SrChannel | WebSource;

const DOCUMENTARY_PROGRAMS = [909, 4112, 2519, 3103]; // P1, P2, P3 and P4 Dokumentär

const SR_API = "https://api.sr.se/api/v2";
const RADIO_BROWSER = "https://all.api.radio-browser.info/json";

const REFRESH_AFTER_MS = DAY_MS;
const MAX_DESCRIPTION_LENGTH = 300;
const EPISODE_PAGE_SIZE = 500;
// autocomplete has to answer within 3 seconds, a slower search goes on and is cached for the next keystroke
const SEARCH_WAIT_MS = 600;
const SEARCH_TIMEOUT_MS = 5000;

type Catalog = { fetchedAt: number; channels: SrChannel[]; episodes: EpisodeSource[] };
const catalogStore = CreateJsonStore<Catalog>("./cache/radioCatalog.json", () => ({ fetchedAt: 0, channels: [], episodes: [] }));

// SR writes dates as "/Date(1797170880000)/"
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
	const response = await Download<{ channels: SrApiChannel[] }>(`${SR_API}/channels`, { params: { format: "json", pagination: false } });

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

async function FetchEpisodes(programId: number): Promise<EpisodeSource[]> {
	const episodes: EpisodeSource[] = [];

	for (let page = 1; ; page++) {
		const response = await Download<{ episodes: SrApiEpisode[]; pagination: { nextpage?: string } }>(`${SR_API}/episodes/index`, {
			params: { programid: programId, format: "json", size: EPISODE_PAGE_SIZE, page },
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
				// a rerun has the date it airs again, its file has been out since the first time
				publishedAt: Math.min(SrDate(episode.publishdateutc) || Infinity, SrDate(file.availablefromutc) || Infinity) || 0,
			});
		}

		if (!response.data.pagination.nextpage) return episodes;
	}
}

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

const searchCache = ExpiringMap<WebSource[]>(10 * MINUTE_MS);
const runningSearches = new Map<string, Promise<WebSource[] | null>>();

// while "rock" has no answer yet, the one for "roc" (or "ro") is filtered down to it
function FromShorterSearch(key: string): WebSource[] {
	for (let length = key.length - 1; length >= 0; length--) {
		const stations = searchCache.Get(key.slice(0, length));
		if (stations) return stations.filter((station) => station.name.toLowerCase().includes(key));
	}
	return [];
}

export async function SearchWebStations(query: string, waitMs = SEARCH_WAIT_MS): Promise<WebSource[]> {
	const key = query.trim().toLowerCase();
	const cached = searchCache.Get(key);
	if (cached) return cached;

	const search = runningSearches.get(key) ?? FetchWebStations(key);
	const answer = await Promise.race([search, Wait(waitMs)]);
	return answer ?? FromShorterSearch(key);
}

function FetchWebStations(key: string): Promise<WebSource[] | null> {
	const search = AskRadioBrowser(key).finally(() => runningSearches.delete(key));
	runningSearches.set(key, search);
	return search;
}

async function AskRadioBrowser(key: string): Promise<WebSource[] | null> {
	try {
		const response = await Download<RadioBrowserStation[]>(`${RADIO_BROWSER}/stations/search`, {
			params: { ...(key ? { name: key } : { countrycode: "SE" }), order: "votes", reverse: true, limit: MAX_CHOICES, hidebroken: true },
			timeout: SEARCH_TIMEOUT_MS,
		});

		// SR's channels come from SR itself, and many stations are listed once per format (AAC, MP3)
		const names = new Set<string>();
		const stations = response.data
			.filter((station) => !/(^|\.)sr\.se\//.test(station.url_resolved))
			.filter((station) => !names.has(station.name.trim().toLowerCase()) && names.add(station.name.trim().toLowerCase()))
			.map(ToWebSource);
		searchCache.Save(key, stations);
		return stations;
	} catch {
		return null;
	}
}

export async function FindSource(id: string): Promise<RadioSource | null> {
	if (/^(bauer|khz|saved):/.test(id)) return FindNetworkStation(id);
	if (id.startsWith("sr:")) return (await GetSrChannels()).find((channel) => channel.id === id) ?? null;
	if (id.startsWith("ep:")) return (await GetEpisodes()).find((episode) => episode.id === id) ?? null;

	if (id.startsWith("web:")) {
		try {
			const response = await Download<RadioBrowserStation[]>(`${RADIO_BROWSER}/stations/byuuid/${encodeURIComponent(id.slice(4))}`);
			return response.data[0] ? ToWebSource(response.data[0]) : null;
		} catch {
			return null;
		}
	}

	return null;
}

type SrNowPlaying = { song: string | null; program: string | null; image: string | null; next: string | null; nextAt: number | null };

type SrSong = { title?: string; artist?: string };
type SrScheduled = { title?: string; starttimeutc?: string; socialimage?: string; program?: { name?: string } };

export async function GetSrNowPlaying(channelId: number): Promise<SrNowPlaying | null> {
	const options = { params: { channelid: channelId, format: "json" }, timeout: 8000 };
	try {
		const [playlist, schedule] = await Promise.all([
			Download<{ playlist?: { song?: SrSong } }>(`${SR_API}/playlists/rightnow`, options),
			Download<{ channel?: { currentscheduledepisode?: SrScheduled; nextscheduledepisode?: SrScheduled } }>(`${SR_API}/scheduledepisodes/rightnow`, options),
		]);

		const song = playlist.data.playlist?.song;
		const current = schedule.data.channel?.currentscheduledepisode;
		const next = schedule.data.channel?.nextscheduledepisode;

		return {
			song: song?.title ? (song.artist ? `${song.artist} - ${song.title}` : song.title) : null,
			program: current?.title ?? current?.program?.name ?? null,
			image: current?.socialimage ?? null,
			next: next?.title ?? null,
			nextAt: next?.starttimeutc ? SrDate(next.starttimeutc) : null,
		};
	} catch {
		return null;
	}
}
