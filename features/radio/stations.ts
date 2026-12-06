import axios from "axios";
import { SafeError } from "../../utils/errorText.js";
import { CreateJsonStore } from "../../utils/jsonStore.js";
import type { RadioSource, WebSource } from "./catalog.js";
import { SAVED_STATIONS } from "./savedStations.js";
import { USER_AGENT } from "../../utils/format.js";

/**
 * The stations of the big Nordic networks, read from their own apps' APIs so the streams are always the current ones
 * Bauer (Mix Megapol, NRJ, and most web channels in Denmark, Norway and Finland) and ILikeRadio (RIX FM, Bandit, Power Hit Radio...)
 * Stations that are on neither and not on radio-browser.info are in savedStations.ts
 */

const HEADERS = { "User-Agent": USER_AGENT };
const BAUER_API = "https://listenapi.planetradio.co.uk/api9.2";
const BAUER_COUNTRIES = ["SE", "DK", "NO", "FI"];
const KHZ_API = "https://app.khz.se/api/v2";
const KHZ_IMAGES = "https://cdn.khz.se/images/300x300";
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;

type NetworkStations = { fetchedAt: number; stations: WebSource[] };
const store = CreateJsonStore<NetworkStations>("./cache/radioStations.json", () => ({ fetchedAt: 0, stations: [] }));

type BauerStream = { streamUrl: string; streamType: string; streamPremium: boolean; streamUsersOnly: boolean };
type BauerStation = { stationCode: string; stationName: string; stationListenBarLogo?: string; stationStreams?: BauerStream[] };

async function FetchBauer(country: string): Promise<WebSource[]> {
	const response = await axios.get<BauerStation[]>(`${BAUER_API}/stations/${country}`, { params: { premium: 1 }, headers: HEADERS, timeout: 15000 });

	return response.data.flatMap((station): WebSource[] => {
		// a stream anyone can listen to, not the HLS one (ffmpeg would have to follow the playlist)
		const streams = (station.stationStreams ?? []).filter((stream) => !stream.streamPremium && !stream.streamUsersOnly && stream.streamType !== "hls");
		const stream = streams.find((candidate) => candidate.streamType === "mp3") ?? streams[0];
		if (!stream) return [];

		return [
			{
				kind: "web",
				id: `bauer:${country}:${station.stationCode}`,
				name: station.stationName.trim(),
				image: station.stationListenBarLogo ?? null,
				streamUrl: stream.streamUrl,
				country,
				provider: "bauer",
			},
		];
	});
}

type KhzChannel = { id: string; name: string; logo?: string; type: string; published: string; livestream?: { url: string; format: string }[] };

async function FetchKhz(): Promise<WebSource[]> {
	const response = await axios.get<KhzChannel[]>(`${KHZ_API}/channel`, { headers: HEADERS, timeout: 15000 });

	return response.data.flatMap((channel): WebSource[] => {
		if (channel.published !== "1" || channel.type === "catchup") return [];
		const streams = channel.livestream ?? [];
		const stream = streams.find((candidate) => candidate.format === "MP3") ?? streams.find((candidate) => candidate.format === "AAC");
		if (!stream) return [];

		return [
			{
				kind: "web",
				id: `khz:${channel.id}`,
				name: channel.name.trim(),
				image: channel.logo ? `${KHZ_IMAGES}/${channel.logo}` : null,
				streamUrl: stream.url,
				country: "SE",
				provider: "khz",
			},
		];
	});
}

/**
 * Reads the station lists of the networks again, at most once a day (5 small requests)
 * A network that doesn't answer keeps its old stations, losing them would be worse than an old stream link
 */
export async function RefreshNetworkStations(force = false): Promise<void> {
	const saved = await store.Get();
	if (!force && Date.now() - saved.fetchedAt < REFRESH_AFTER_MS) return;

	const fresh: WebSource[] = [];
	const failed: string[] = [];
	const Read = async (prefix: string, fetch: () => Promise<WebSource[]>) => {
		try {
			fresh.push(...(await fetch()));
		} catch (error) {
			failed.push(prefix);
			console.error(`Could not read the radio stations of ${prefix}:`, SafeError(error));
		}
	};

	for (const country of BAUER_COUNTRIES) await Read(`bauer:${country}:`, () => FetchBauer(country));
	await Read("khz:", FetchKhz);

	const kept = saved.stations.filter((station) => failed.some((prefix) => station.id.startsWith(prefix)));
	saved.stations = [...fresh, ...kept];
	saved.fetchedAt = Date.now();
	await store.Save();
}

/** Every station of the networks and the saved ones */
export async function GetNetworkStations(): Promise<WebSource[]> {
	return [...(await store.Get()).stations, ...SAVED_STATIONS];
}

export async function FindNetworkStation(id: string): Promise<RadioSource | null> {
	return (await GetNetworkStations()).find((station) => station.id === id) ?? null;
}

// ---- What's playing ----

export type StationNowPlaying = { song: string | null; program: string | null; image: string | null };

type BauerNowPlaying = {
	stationCode: string;
	stationNowPlaying?: { nowPlayingTrack?: string; nowPlayingArtist?: string; nowPlayingImage?: string };
	stationOnAir?: { episodeTitle?: string };
};
type KhzTimeline = { song?: { title?: string; artist_name?: string; cover_art?: string; artist?: { name?: string } } }[];

/** The song on a Bauer or ILikeRadio station, from their own API (with the cover). null for the others, they use the stream's titles */
export async function GetStationNowPlaying(station: WebSource): Promise<StationNowPlaying | null> {
	try {
		if (station.provider === "bauer") {
			const [, country, code] = station.id.split(":");
			const response = await axios.get<BauerNowPlaying[]>(`${BAUER_API}/stations_nowplaying/${country}`, { params: { premium: 1 }, headers: HEADERS, timeout: 8000 });
			const now = response.data.find((entry) => entry.stationCode === code);
			const track = now?.stationNowPlaying;
			return {
				song: track?.nowPlayingTrack ? [track.nowPlayingArtist, track.nowPlayingTrack].filter(Boolean).join(" — ") : null,
				program: now?.stationOnAir?.episodeTitle || null,
				image: track?.nowPlayingImage ?? null,
			};
		}

		if (station.provider === "khz") {
			const response = await axios.get<KhzTimeline>(`${KHZ_API}/timeline`, { params: { channel_id: station.id.slice(4), limit: 1 }, headers: HEADERS, timeout: 8000 });
			const song = response.data[0]?.song;
			const artist = song?.artist_name ?? song?.artist?.name;
			return {
				song: song?.title ? [artist, song.title].filter(Boolean).join(" — ") : null,
				program: null,
				image: song?.cover_art ? `${KHZ_IMAGES}/${song.cover_art}` : null,
			};
		}
	} catch {
		// the stream's own titles are used instead
	}
	return null;
}
