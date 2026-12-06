import { type ChildProcess, spawn } from "node:child_process";
import type { Readable } from "node:stream";
import {
	type AudioPlayer,
	AudioPlayerStatus,
	type AudioResource,
	createAudioPlayer,
	createAudioResource,
	entersState,
	joinVoiceChannel,
	NoSubscriberBehavior,
	StreamType,
	type VoiceConnection,
	VoiceConnectionStatus,
} from "@discordjs/voice";
import type { Guild, GuildMember, Message, VoiceBasedChannel } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import { COLORS } from "../../utils/embeds.js";
import { IsStaff } from "../../utils/permissions.js";
import { GetSrNowPlaying, type RadioSource } from "./catalog.js";
import { OpenIcyStream, StationError } from "./icy.js";
import { GetStationNowPlaying } from "./stations.js";
import { CleanTitle, GetShoutcastTitle } from "./titles.js";
import { SaveProgress } from "./listeners.js";
import { Cut } from "../../utils/format.js";

export const RADIO_BUTTON_ID = "radio";
export const RADIO_COLOR = COLORS.sky;

const DEFAULT_VOLUME = 0.5;
const VOLUME_STEP = 0.1;
const MAX_VOLUME = 1;
export const SKIP_SECONDS = 30;

// how long the radio waits in an empty channel, someone who drops for a moment shouldn't stop it
const EMPTY_GRACE_MS = 30 * 1000;
const TICK_MS = 15 * 1000;
// a stream that drops this often in the window is given up on
const MAX_RESTARTS = 5;
const RESTART_WINDOW_MS = 10 * 60 * 1000;
const RESTART_DELAY_MS = 3000;
// the 🎶 button shows this many of the last songs
const MAX_SONGS = 10;
// what the 💤 button steps through, in minutes, after the last one it turns off
const SLEEP_STEPS = [30, 60, 90];
const PROGRESS_BAR_LENGTH = 16;

type NowPlaying = { title: string | null; program: string | null; image: string | null; next: string | null; nextAt: number | null };
export type PlayedSong = { title: string; station: string; at: number };

type Session = {
	guildId: string;
	channelId: string;
	source: RadioSource;
	startedBy: string;
	connection: VoiceConnection;
	player: AudioPlayer;
	resource: AudioResource | null;
	ffmpeg: ChildProcess | null;
	download: AbortController | null;
	volume: number;
	paused: boolean;
	/** Where in the episode the current stream started, in seconds */
	offset: number;
	/** Where the episode was when it was paused */
	pausedAt: number;
	nowPlaying: NowPlaying;
	panel: Message | null;
	lastPanel: string;
	panelEdit: Promise<unknown>;
	restarts: number[];
	ticks: number;
	ticker: NodeJS.Timeout | null;
	emptyTimer: NodeJS.Timeout | null;
	/** When the sleep timer stops the radio, null if there is none */
	sleepAt: number | null;
	sleepTimer: NodeJS.Timeout | null;
	/** The last songs, newest first, only in memory */
	songs: PlayedSong[];
	/** The live station from before the last switch, for the ↩️ button */
	previous: RadioSource | null;
	/** An old Shoutcast stream whose titles fetch can't read, they come from the server's status page instead */
	titlesFromServer: boolean;
	stopping: boolean;
};

const sessions = new Map<string, Session>();
const EMPTY_NOW_PLAYING: NowPlaying = { title: null, program: null, image: null, next: null, nextAt: null };

export const GetSession = (guildId: string): Session | null => sessions.get(guildId) ?? null;

/** "12:05" or "1:02:05" */
export function FormatClock(totalSeconds: number): string {
	const seconds = Math.max(0, Math.floor(totalSeconds));
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	const rest = String(seconds % 60).padStart(2, "0");
	return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

/** Where the episode is right now, in seconds */
export function Position(session: Session): number {
	if (session.paused) return session.pausedAt;
	return session.offset + (session.resource?.playbackDuration ?? 0) / 1000;
}

// ---- The audio ----

/** Ends the stream that is playing now, without anything treating it as the end of the radio */
function EndStream(session: Session): void {
	session.resource = null;
	session.download?.abort();
	session.download = null;
	session.ffmpeg?.kill();
	session.ffmpeg = null;
}

// ffmpeg comes with the docker image, FFMPEG_PATH is for a computer where it isn't on the PATH
const FfmpegPath = () => process.env.FFMPEG_PATH || "ffmpeg";

/** ffmpeg turns any stream into the raw audio discord wants, and for episodes it starts at the right second */
function StartFfmpeg(input: string | Readable, startAt: number): ChildProcess {
	const fromUrl = typeof input === "string";
	const ffmpeg = spawn(FfmpegPath(), [
		"-hide_banner",
		"-loglevel",
		"error",
		...(fromUrl ? ["-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "5"] : []),
		...(startAt > 0 ? ["-ss", String(Math.floor(startAt))] : []),
		"-i",
		fromUrl ? input : "pipe:0",
		"-vn",
		"-f",
		"s16le",
		"-ar",
		"48000",
		"-ac",
		"2",
		"pipe:1",
	]);

	ffmpeg.on("error", (error) => console.error("Could not start ffmpeg for the radio (is it installed?):", error.message));
	ffmpeg.stderr?.on("data", (data) => console.error(`[radio ffmpeg] ${String(data).trim()}`));
	// the pipe closes when ffmpeg is killed, which is expected
	ffmpeg.stdin?.on("error", () => null);
	if (!fromUrl) input.pipe(ffmpeg.stdin as NodeJS.WritableStream);
	return ffmpeg;
}

/** Starts the source from a second (only episodes can start later than 0), the old stream is ended first */
async function PlayFrom(session: Session, startAt: number): Promise<void> {
	EndStream(session);
	session.paused = false;
	session.offset = session.source.kind === "episode" ? startAt : 0;

	let input: string | Readable = session.source.streamUrl;
	// live streams are opened here first, so a station that is down gives a clear error and not a crashing ffmpeg
	if (session.source.kind === "web" || session.source.kind === "sr") {
		const download = new AbortController();
		session.download = download;
		const source = session.source;
		session.titlesFromServer = false;
		input = await OpenIcyStream(source.streamUrl, download.signal, (title) => {
			// SR, Bauer and ILikeRadio have better titles (with the cover) in their API
			if (session.source !== source || source.kind === "sr" || source.provider === "bauer" || source.provider === "khz") return;
			SetNowPlaying(session, { ...session.nowPlaying, title: CleanTitle(title, source.name) });
			RefreshPanel(session);
		}).catch((error: unknown) => {
			// old Shoutcast servers answer "ICY 200 OK", which fetch can't read but ffmpeg can, the titles come from their status page then
			if (error instanceof StationError) throw error;
			session.titlesFromServer = source.kind === "web";
			return source.streamUrl;
		});
		// stopped or switched while the station was answering
		if (session.download !== download) {
			download.abort();
			return;
		}
	}

	session.ffmpeg = StartFfmpeg(input, session.offset);
	const resource = createAudioResource(session.ffmpeg.stdout as Readable, { inputType: StreamType.Raw, inlineVolume: true });
	resource.volume?.setVolume(session.volume);
	session.resource = resource;
	session.player.play(resource);
}

/** The stream ended on its own: an episode that reached the end is done, anything else is started again */
async function OnStreamEnded(session: Session, ended: AudioResource): Promise<void> {
	if (session.stopping || session.paused || ended !== session.resource) return;

	const source = session.source;
	if (source.kind === "episode") {
		const position = session.offset + ended.playbackDuration / 1000;
		if (position >= source.durationSeconds - 10) {
			// after the stop, which saves the position, so it ends up as finished
			await StopRadio(session.guildId);
			await SaveProgress(session.guildId, session.startedBy, source.id, source.durationSeconds, source.durationSeconds);
			return;
		}
	}

	const now = Date.now();
	session.restarts = [...session.restarts.filter((time) => now - time < RESTART_WINDOW_MS), now];
	if (session.restarts.length > MAX_RESTARTS) {
		console.error(`The radio stream of ${source.name} kept dropping, stopping it.`);
		await StopWithNotice(session, "The stream kept dropping.");
		return;
	}

	const resumeAt = source.kind === "episode" ? session.offset + ended.playbackDuration / 1000 : 0;
	setTimeout(() => {
		if (sessions.get(session.guildId) !== session || session.stopping || session.source !== source) return;
		PlayFrom(session, resumeAt).catch((error) => {
			// a station that doesn't answer anymore leaves a silent radio otherwise
			console.error(`Could not restart the radio stream of ${source.name}:`, error instanceof StationError ? error.message : error);
			StopWithNotice(session, error instanceof StationError ? `${error.message}.` : "The station stopped answering.").catch(() => null);
		});
	}, RESTART_DELAY_MS);
}

// ---- The panel ----

/** Discord only takes http(s) links for images, some stations have other things there */
const SafeUrl = (url: string | null | undefined): string | null => (url && /^https?:\/\/\S+$/.test(url) && url.length < 500 ? url : null);

function ProgressBar(position: number, duration: number): string {
	const filled = Math.min(PROGRESS_BAR_LENGTH - 1, Math.floor((position / duration) * PROGRESS_BAR_LENGTH));
	return `\`${FormatClock(position)}\` ${"━".repeat(filled)}●${"─".repeat(PROGRESS_BAR_LENGTH - 1 - filled)} \`${FormatClock(duration)}\``;
}

/** "💤 25 min" while the sleep timer runs, a footer can't show discord's <t:> times */
function SleepText(session: Session): string {
	if (!session.sleepAt) return "";
	return ` · 💤 ${Math.max(1, Math.ceil((session.sleepAt - Date.now()) / 60000))} min`;
}

export function BuildEmbed(session: Session): EmbedBuilder {
	const { source, nowPlaying } = session;
	const embed = new EmbedBuilder()
		.setColor(RADIO_COLOR)
		.setFooter({ text: `${session.paused ? "⏸️ Paused" : "▶️ Playing"} · 🔊 ${Math.round(session.volume * 100)}%${SleepText(session)}` });

	if (source.kind === "episode") {
		const description = source.description ? `${Cut(source.description, 300)}\n\n` : "";
		return embed
			.setAuthor({ name: `🎧 ${source.program}` })
			.setTitle(Cut(source.name, 256))
			.setURL(SafeUrl(source.pageUrl))
			.setThumbnail(SafeUrl(source.image))
			.setDescription(`${description}${ProgressBar(Position(session), source.durationSeconds)}`);
	}

	const lines = [
		nowPlaying.title && nowPlaying.program ? `🎙️ ${nowPlaying.program}` : null,
		nowPlaying.next ? `⏭️ ${nowPlaying.next}${nowPlaying.nextAt ? ` <t:${Math.floor(nowPlaying.nextAt / 1000)}:t>` : ""}` : null,
	].filter(Boolean);

	return embed
		.setAuthor({ name: `📻 ${Cut(source.name, 200)}`, iconURL: SafeUrl(source.image) ?? undefined })
		.setTitle(Cut(nowPlaying.title ?? nowPlaying.program ?? "Live", 256))
		.setThumbnail(SafeUrl(nowPlaying.image) ?? SafeUrl(source.image))
		.setDescription(lines.length > 0 ? lines.join("\n") : null);
}

const Button = (action: string, emoji: string, style = ButtonStyle.Secondary, label?: string) => {
	const button = new ButtonBuilder().setCustomId(`${RADIO_BUTTON_ID}:${action}`).setEmoji(emoji).setStyle(style);
	return label ? button.setLabel(label) : button;
};

function BuildButtons(session: Session): ActionRowBuilder<ButtonBuilder>[] {
	const pause = Button("pause", session.paused ? "▶️" : "⏸️", ButtonStyle.Primary);
	const volume = [Button("volumedown", "🔉"), Button("volumeup", "🔊")];
	const stop = Button("stop", "✖️", ButtonStyle.Danger);
	const sleep = Button("sleep", "💤", session.sleepAt ? ButtonStyle.Primary : ButtonStyle.Secondary);

	if (session.source.kind === "episode") {
		return [
			new ActionRowBuilder<ButtonBuilder>().addComponents(Button("back", "⏪", ButtonStyle.Secondary, `${SKIP_SECONDS}s`), pause, Button("forward", "⏩", ButtonStyle.Secondary, `${SKIP_SECONDS}s`), stop),
			new ActionRowBuilder<ButtonBuilder>().addComponents(...volume, sleep),
		];
	}

	const extras = [Button("songs", "🎶"), sleep];
	const song = session.nowPlaying.title;
	if (song) extras.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setEmoji("🎧").setLabel("Spotify").setURL(SpotifySearch(song)));
	if (session.previous) extras.push(Button("previous", "↩️", ButtonStyle.Secondary, Cut(session.previous.name, 40)));

	return [
		new ActionRowBuilder<ButtonBuilder>().addComponents(pause, ...volume, Button("favorite", "⭐"), stop),
		new ActionRowBuilder<ButtonBuilder>().addComponents(...extras),
	];
}

export function BuildPanel(session: Session) {
	return { content: "", embeds: [BuildEmbed(session)], components: BuildButtons(session), allowedMentions: { parse: [] } };
}

/** Edits the panel when something on it changed, one edit at a time */
export function RefreshPanel(session: Session): void {
	const panel = BuildPanel(session);
	const rendered = JSON.stringify(panel.embeds[0].toJSON()) + JSON.stringify(panel.components.map((row) => row.toJSON()));
	if (!session.panel || rendered === session.lastPanel) return;

	session.lastPanel = rendered;
	session.panelEdit = session.panelEdit.then(() => session.panel?.edit(panel)).catch(() => null);
}

/** After a button changed it, so the next refresh doesn't edit it again */
export function MarkPanelShown(session: Session): void {
	const panel = BuildPanel(session);
	session.lastPanel = JSON.stringify(panel.embeds[0].toJSON()) + JSON.stringify(panel.components.map((row) => row.toJSON()));
}

/**
 * Adds a song to the front of the list, unless it is the one that is already first
 * @returns The new list, at most MAX_SONGS long
 */
export function AddSong(songs: PlayedSong[], title: string, station: string, now = Date.now()): PlayedSong[] {
	if (songs[0]?.title === title && songs[0]?.station === station) return songs;
	return [{ title, station, at: now }, ...songs].slice(0, MAX_SONGS);
}

function SetNowPlaying(session: Session, nowPlaying: NowPlaying): void {
	session.nowPlaying = nowPlaying;
	if (nowPlaying.title) session.songs = AddSong(session.songs, nowPlaying.title, session.source.name);
}

/** A Spotify search for a song, the link buttons can't be longer than 512 characters */
export const SpotifySearch = (title: string): string => `https://open.spotify.com/search/${encodeURIComponent(title.slice(0, 100))}`;

/** What the 💤 button sets next, from how many ms the timer has left (null when there is none). null turns it off */
export function NextSleepMinutes(remainingMs: number | null): number | null {
	if (remainingMs === null) return SLEEP_STEPS[0];
	// a minute of slack, so pressing it right after setting 30 min goes to 60 and not 30 again
	return SLEEP_STEPS.find((minutes) => minutes * 60 * 1000 > remainingMs + 60 * 1000) ?? null;
}

async function UpdateNowPlaying(session: Session): Promise<void> {
	const source = session.source;

	if (source.kind === "sr") {
		const now = await GetSrNowPlaying(source.channelId);
		if (now && session.source === source) SetNowPlaying(session, { title: now.song, program: now.program, image: now.image, next: now.next, nextAt: now.nextAt });
	} else if (source.kind === "web") {
		const now = await GetStationNowPlaying(source);
		if (now && session.source === source) SetNowPlaying(session, { ...EMPTY_NOW_PLAYING, title: now.song, program: now.program, image: now.image });
		else if (!now && session.titlesFromServer) {
			const title = CleanTitle(await GetShoutcastTitle(source.streamUrl), source.name);
			if (session.source === source && session.titlesFromServer) SetNowPlaying(session, { ...EMPTY_NOW_PLAYING, title });
		}
	}
}

// where someone is in a documentary is saved this often, so a restart or crash doesn't lose much
const PROGRESS_SAVE_TICKS = 4;

/** Every tick: what's playing on SR (every other tick) and the progress of episodes */
async function Tick(session: Session): Promise<void> {
	session.ticks++;
	if (session.ticks % 2 === 0) await UpdateNowPlaying(session);
	if (session.ticks % PROGRESS_SAVE_TICKS === 0 && !session.paused) await SaveEpisodeProgress(session);
	RefreshPanel(session);
}

// ---- Starting and stopping ----

/** Joins the channel and waits until the connection works, null if it didn't within 20 seconds */
async function Connect(channel: VoiceBasedChannel): Promise<VoiceConnection | null> {
	const connection = joinVoiceChannel({
		channelId: channel.id,
		guildId: channel.guild.id,
		adapterCreator: channel.guild.voiceAdapterCreator,
		selfDeaf: true,
	});

	try {
		await entersState(connection, VoiceConnectionStatus.Ready, 20000);
		return connection;
	} catch {
		connection.destroy();
		return null;
	}
}

function CreateSession(channel: VoiceBasedChannel, connection: VoiceConnection, source: RadioSource, startedBy: string): Session {
	const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Play } });
	connection.subscribe(player);

	const session: Session = {
		guildId: channel.guild.id,
		channelId: channel.id,
		source,
		startedBy,
		connection,
		player,
		resource: null,
		ffmpeg: null,
		download: null,
		volume: DEFAULT_VOLUME,
		paused: false,
		offset: 0,
		pausedAt: 0,
		nowPlaying: EMPTY_NOW_PLAYING,
		panel: null,
		lastPanel: "",
		panelEdit: Promise.resolve(),
		restarts: [],
		ticks: 0,
		ticker: null,
		emptyTimer: null,
		sleepAt: null,
		sleepTimer: null,
		songs: [],
		previous: null,
		titlesFromServer: false,
		stopping: false,
	};

	player.on("stateChange", (oldState, newState) => {
		if (newState.status === AudioPlayerStatus.Idle && oldState.status !== AudioPlayerStatus.Idle) {
			OnStreamEnded(session, oldState.resource).catch((error) => console.error("Radio stream end:", error));
		}
	});
	player.on("error", (error) => console.error("Radio player:", error.message));

	// moved or a network hiccup: discord reconnects within a few seconds, otherwise the radio stops
	connection.on(VoiceConnectionStatus.Disconnected, async () => {
		try {
			await Promise.race([entersState(connection, VoiceConnectionStatus.Signalling, 5000), entersState(connection, VoiceConnectionStatus.Connecting, 5000)]);
		} catch {
			await StopRadio(session.guildId);
		}
	});
	connection.on(VoiceConnectionStatus.Destroyed, () => {
		StopRadio(session.guildId).catch(() => null);
	});

	session.ticker = setInterval(() => {
		Tick(session).catch((error) => console.error("Radio tick:", error));
	}, TICK_MS);

	return session;
}

/** Saves where the person who started an episode was, so they can go on from there */
async function SaveEpisodeProgress(session: Session): Promise<void> {
	if (session.source.kind !== "episode") return;
	await SaveProgress(session.guildId, session.startedBy, session.source.id, Position(session), session.source.durationSeconds).catch(() => null);
}

// one start at a time per server: two at once would share one voice connection, and the second would destroy it
const starting = new Map<string, Promise<string | null>>();

/**
 * Plays a source in a voice channel. In the channel the radio is already in, only the source changes
 * The panel with the buttons is posted in the chat of the voice channel
 * @returns Why it couldn't start, null if it did
 */
export function StartRadio(channel: VoiceBasedChannel, member: GuildMember, source: RadioSource, startAt = 0): Promise<string | null> {
	const guildId = channel.guild.id;
	const next = (starting.get(guildId) ?? Promise.resolve(null))
		.catch(() => null)
		.then(() => StartRadioNow(channel, member, source, startAt));
	starting.set(guildId, next);
	next
		.finally(() => {
			if (starting.get(guildId) === next) starting.delete(guildId);
		})
		.catch(() => null);
	return next;
}

async function StartRadioNow(channel: VoiceBasedChannel, member: GuildMember, source: RadioSource, startAt: number): Promise<string | null> {
	let session = sessions.get(channel.guild.id);

	if (session && session.channelId !== channel.id) await StopRadio(channel.guild.id);
	session = sessions.get(channel.guild.id);

	if (session) {
		await SaveEpisodeProgress(session);
		// an episode isn't kept, it would start over from the beginning
		if (session.source.kind !== "episode" && session.source.id !== source.id) session.previous = session.source;
		// from an episode back to the station that was before it, there is nothing to go back to then
		if (session.previous?.id === source.id) session.previous = null;
		session.source = source;
		session.startedBy = member.id;
		session.nowPlaying = EMPTY_NOW_PLAYING;
		session.restarts = [];
	} else {
		const connection = await Connect(channel);
		if (!connection) return "I couldn't join the voice channel, try again in a moment.";

		session = CreateSession(channel, connection, source, member.id);
		sessions.set(channel.guild.id, session);
	}

	try {
		await PlayFrom(session, startAt);
	} catch (error) {
		console.error(`Could not play ${source.name}:`, error instanceof StationError ? error.message : error);
		await StopRadio(channel.guild.id);
		return error instanceof StationError ? `${error.message}, try another station.` : "That station didn't answer, try another one.";
	}

	await UpdateNowPlaying(session);
	await PostPanel(session, channel);
	return null;
}

/** A new panel at the bottom of the chat, the old one is removed. It stays without one if the bot can't write there */
async function PostPanel(session: Session, channel: VoiceBasedChannel): Promise<void> {
	const old = session.panel;
	session.panel = null;
	await old?.delete().catch(() => null);

	session.panel = await channel.send(BuildPanel(session)).catch(() => null);
	MarkPanelShown(session);
}

/** Stops the radio and says why in the chat, so it doesn't just leave without a word */
async function StopWithNotice(session: Session, why: string): Promise<void> {
	const channel = session.panel?.channel;
	await StopRadio(session.guildId);
	if (!channel?.isSendable()) return;

	const notice = new EmbedBuilder().setColor(COLORS.warning).setDescription(`📻 The radio stopped. ${why}`);
	await channel.send({ embeds: [notice] }).catch(() => null);
}

/** Stops the radio, leaves the channel and removes the panel */
export async function StopRadio(guildId: string): Promise<void> {
	const session = sessions.get(guildId);
	if (!session || session.stopping) return;
	session.stopping = true;
	sessions.delete(guildId);

	await SaveEpisodeProgress(session);
	if (session.ticker) clearInterval(session.ticker);
	if (session.emptyTimer) clearTimeout(session.emptyTimer);
	if (session.sleepTimer) clearTimeout(session.sleepTimer);

	EndStream(session);
	session.player.stop(true);
	if (session.connection.state.status !== VoiceConnectionStatus.Destroyed) session.connection.destroy();

	await session.panelEdit;
	await session.panel?.delete().catch(() => null);
}

// ---- What the buttons and commands do ----

/** Pausing a live station stops the stream, unpausing goes back to live. An episode goes on where it was */
export async function TogglePause(session: Session): Promise<void> {
	if (session.paused) {
		await PlayFrom(session, session.pausedAt);
		return;
	}

	session.pausedAt = Position(session);
	session.paused = true;
	EndStream(session);
	session.player.stop(true);
	await SaveEpisodeProgress(session);
}

/**
 * Stops the radio after a while, a new timer replaces the old one
 * @param ms null turns the timer off
 */
export function SetSleepTimer(session: Session, ms: number | null): void {
	if (session.sleepTimer) clearTimeout(session.sleepTimer);
	session.sleepTimer = null;
	session.sleepAt = null;

	if (ms !== null) {
		session.sleepAt = Date.now() + ms;
		session.sleepTimer = setTimeout(() => {
			session.sleepTimer = null;
			StopRadio(session.guildId).catch((error) => console.error("Radio sleep timer:", error));
		}, ms);
	}
	RefreshPanel(session);
}

export function ChangeVolume(session: Session, up: boolean): void {
	const next = session.volume + (up ? VOLUME_STEP : -VOLUME_STEP);
	session.volume = Math.round(Math.min(MAX_VOLUME, Math.max(VOLUME_STEP, next)) * 10) / 10;
	session.resource?.volume?.setVolume(session.volume);
}

/**
 * Jumps to a second of the episode, it stays paused if it was
 * @returns the second it jumped to, a time past the end is moved to just before it
 */
export async function SeekTo(session: Session, seconds: number): Promise<number> {
	if (session.source.kind !== "episode") return 0;
	const target = Math.max(0, Math.min(seconds, session.source.durationSeconds - 5));

	if (session.paused) {
		session.pausedAt = target;
		return target;
	}
	await PlayFrom(session, target);
	return target;
}

/** Who can use the buttons: the people in the channel with the radio, and the staff */
export async function CanControl(session: Session, member: GuildMember): Promise<boolean> {
	return member.voice.channelId === session.channelId || (await IsStaff(member));
}

/** How many people (not bots) are in a voice channel */
export const CountListeners = (channel: VoiceBasedChannel | null | undefined): number => channel?.members.filter((member) => !member.user.bot).size ?? 0;

/**
 * Called when someone joins or leaves a voice channel: the radio stops a while after the last person left
 * Also follows the bot when someone drags it to another channel
 */
export function CheckListeners(guild: Guild): void {
	const session = sessions.get(guild.id);
	if (!session) return;

	const botChannelId = guild.members.me?.voice.channelId;
	if (botChannelId && botChannelId !== session.channelId) session.channelId = botChannelId;

	const channel = guild.channels.cache.get(session.channelId) as VoiceBasedChannel | undefined;
	if (CountListeners(channel) > 0) {
		if (session.emptyTimer) clearTimeout(session.emptyTimer);
		session.emptyTimer = null;
		return;
	}

	session.emptyTimer ??= setTimeout(() => {
		session.emptyTimer = null;
		const now = guild.channels.cache.get(session.channelId) as VoiceBasedChannel | undefined;
		if (CountListeners(now) === 0) StopRadio(guild.id).catch(() => null);
	}, EMPTY_GRACE_MS);
}
