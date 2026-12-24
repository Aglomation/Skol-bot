import { DAY_MS } from "../../utils/duration.js";
import { Download } from "../../utils/http.js";
import { CreateJsonStore } from "../../utils/jsonStore.js";
import type { RadioSource, WebSource } from "./catalog.js";
import { SAVED_STATIONS } from "./savedStations.js";
import type { NowPlaying } from "./session.js";

// Bauer has Mix Megapol and NRJ, khz is ILikeRadio with RIX FM, Bandit and Power Hit Radio
const BAUER_API = "https://listenapi.planetradio.co.uk/api9.2";
const BAUER_COUNTRIES = ["SE", "DK", "NO", "FI"];
const KHZ_API = "https://app.khz.se/api/v2";
const KHZ_IMAGES = "https://cdn.khz.se/images/300x300";

type NetworkStations = { fetchedAt: number; stations: WebSource[] };
const store = CreateJsonStore<NetworkStations>("./cache/radioStations.json", () => ({ fetchedAt: 0, stations: [] }));

type BauerStream = { streamUrl: string; streamType: string; streamPremium: boolean; streamUsersOnly: boolean };
type BauerStation = { stationCode: string; stationName: string; stationListenBarLogo: string; stationStreams: BauerStream[] };

async function FetchBauer(country: string): Promise<WebSource[]> {
	const response = await Download<BauerStation[]>(`${BAUER_API}/stations/${country}`, { params: { premium: 1 } });

	return response.data.flatMap((station): WebSource[] => {
		// an hls stream is a playlist that ffmpeg would have to follow, not the audio itself
		const streams = station.stationStreams.filter((stream) => !stream.streamPremium && !stream.streamUsersOnly && stream.streamType !== "hls");
		const stream = streams.find((candidate) => candidate.streamType === "mp3") ?? streams[0];
		if (!stream) return [];

		return [
			{
				kind: "web",
				id: `bauer:${country}:${station.stationCode}`,
				name: station.stationName,
				image: station.stationListenBarLogo,
				streamUrl: stream.streamUrl,
				country,
				provider: "bauer",
			},
		];
	});
}

type KhzChannel = { id: string; name: string; logo: string; type: string; published: string; livestream: { url: string; format: string }[] };

async function FetchKhz(): Promise<WebSource[]> {
	const response = await Download<KhzChannel[]>(`${KHZ_API}/channel`);

	return response.data.flatMap((channel): WebSource[] => {
		if (channel.published !== "1" || channel.type === "catchup") return [];
		const stream = channel.livestream.find(({ format }) => format === "MP3") ?? channel.livestream.find(({ format }) => format === "AAC");
		if (!stream) return [];

		return [
			{
				kind: "web",
				id: `khz:${channel.id}`,
				name: channel.name,
				image: `${KHZ_IMAGES}/${channel.logo}`,
				streamUrl: stream.url,
				country: "SE",
				provider: "khz",
			},
		];
	});
}

export async function RefreshNetworkStations(): Promise<void> {
	const saved = await store.Get();
	if (Date.now() - saved.fetchedAt < DAY_MS) return;

	const networks = await Promise.all([...BAUER_COUNTRIES.map(FetchBauer), FetchKhz()]);
	saved.stations = networks.flat();
	saved.fetchedAt = Date.now();
	await store.Save();
}

export async function GetNetworkStations(): Promise<WebSource[]> {
	return [...(await store.Get()).stations, ...SAVED_STATIONS];
}

export async function FindNetworkStation(id: string): Promise<RadioSource | null> {
	return (await GetNetworkStations()).find((station) => station.id === id) ?? null;
}

type BauerNowPlaying = {
	stationCode: string;
	stationNowPlaying: { nowPlayingTrack?: string; nowPlayingArtist: string; nowPlayingImage?: string };
	stationOnAir: { episodeTitle?: string };
};
type KhzTimeline = { song?: { title: string; artist_name: string; cover_art?: string } }[];

export async function GetStationNowPlaying(station: WebSource): Promise<Partial<NowPlaying> | null> {
	if (station.provider === "bauer") {
		const [, country, code] = station.id.split(":");
		const response = await Download<BauerNowPlaying[]>(`${BAUER_API}/stations_nowplaying/${country}`, { params: { premium: 1 }, timeout: 8000 });
		const now = response.data.find((entry) => entry.stationCode === code);
		const track = now?.stationNowPlaying;
		return {
			title: track?.nowPlayingTrack ? `${track.nowPlayingArtist} - ${track.nowPlayingTrack}` : null,
			program: now?.stationOnAir.episodeTitle || null,
			image: track?.nowPlayingImage ?? null,
		};
	}

	if (station.provider === "khz") {
		const response = await Download<KhzTimeline>(`${KHZ_API}/timeline`, { params: { channel_id: station.id.slice(4), limit: 1 }, timeout: 8000 });
		const song = response.data[0]?.song;
		return {
			title: song ? `${song.artist_name} - ${song.title}` : null,
			image: song?.cover_art ? `${KHZ_IMAGES}/${song.cover_art}` : null,
		};
	}

	return null;
}
