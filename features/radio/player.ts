import type { Readable } from "node:stream";
import type { AudioResource, VoiceConnection } from "@discordjs/voice";
import { AudioPlayerStatus, createAudioPlayer, createAudioResource, entersState, joinVoiceChannel, NoSubscriberBehavior, StreamType, VoiceConnectionStatus } from "@discordjs/voice";
import type { Guild, GuildMember, VoiceBasedChannel } from "discord.js";
import { EmbedBuilder } from "discord.js";
import { InOrder } from "../../utils/async.js";
import { MINUTE_MS } from "../../utils/duration.js";
import { COLORS, Fail } from "../../utils/embeds.js";
import { Clamp } from "../../utils/numbers.js";
import { IsStaff } from "../../utils/permissions.js";
import { Respond } from "../../utils/respond.js";
import type { LiveSource, RadioSource } from "./catalog.js";
import { StartFfmpeg } from "./ffmpeg.js";
import { OpenIcyStream, StationError } from "./icy.js";
import { SaveProgress } from "./listeners.js";
import { SetNowPlaying, UpdateNowPlaying } from "./nowPlaying.js";
import { BuildPanel, MarkPanelShown, RefreshPanel } from "./panel.js";
import type { Session } from "./session.js";
import { EMPTY_NOW_PLAYING, Position } from "./session.js";
import { CleanTitle } from "./titles.js";

const DEFAULT_VOLUME = 0.5;
const VOLUME_STEP = 0.1;
const MAX_VOLUME = 1;

const EMPTY_GRACE_MS = 30 * 1000;
const TICK_MS = 15 * 1000;
const MAX_RESTARTS = 5;
const RESTART_WINDOW_MS = 10 * MINUTE_MS;
const RESTART_DELAY_MS = 3000;

const sessions = new Map<string, Session>();

export const GetSession = (guildId: string): Session | null => sessions.get(guildId) ?? null;

function EndStream(session: Session): void {
	// so OnStreamEnded doesn't take this for a stream that dropped
	session.resource = null;
	session.download?.abort();
	session.download = null;
	session.ffmpeg?.kill();
	session.ffmpeg = null;
}

async function OpenLiveStream(session: Session, source: LiveSource): Promise<string | Readable | null> {
	const download = new AbortController();
	session.download = download;
	session.titlesFromServer = false;

	const hasTitlesInApi = source.kind === "sr" || source.provider === "bauer" || source.provider === "khz";
	const stream = await OpenIcyStream(source.streamUrl, download.signal, (title) => {
		if (session.source !== source || hasTitlesInApi) return;
		SetNowPlaying(session, { ...session.nowPlaying, title: CleanTitle(title, source.name) });
		RefreshPanel(session);
	}).catch((error: unknown) => {
		// old Shoutcast servers answer "ICY 200 OK", which fetch can't read but ffmpeg can
		if (error instanceof StationError) throw error;
		session.titlesFromServer = source.kind === "web";
		return source.streamUrl;
	});

	if (session.download === download) return stream;
	// stopped or switched while the station was answering
	download.abort();
	return null;
}

async function PlayFrom(session: Session, startAt: number): Promise<void> {
	const source = session.source;
	EndStream(session);
	session.paused = false;
	session.offset = source.kind === "episode" ? startAt : 0;

	const input = source.kind === "episode" ? source.streamUrl : await OpenLiveStream(session, source);
	if (!input) return;

	session.ffmpeg = StartFfmpeg(input, session.offset);
	const resource = createAudioResource(session.ffmpeg.stdout as Readable, { inputType: StreamType.Raw, inlineVolume: true });
	resource.volume?.setVolume(session.volume);
	session.resource = resource;
	session.player.play(resource);
}

async function OnStreamEnded(session: Session, ended: AudioResource): Promise<void> {
	if (session.stopping || session.paused || ended !== session.resource) return;

	const source = session.source;
	if (source.kind === "episode") {
		const position = session.offset + ended.playbackDuration / 1000;
		if (position >= source.durationSeconds - 10) {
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
			console.error(`Could not restart the radio stream of ${source.name}:`, error instanceof StationError ? error.message : error);
			StopWithNotice(session, error instanceof StationError ? `${error.message}.` : "The station stopped answering.").catch(() => null);
		});
	}, RESTART_DELAY_MS);
}

const PROGRESS_SAVE_TICKS = 4;

async function Tick(session: Session): Promise<void> {
	session.ticks++;
	if (session.ticks % 2 === 0) await UpdateNowPlaying(session);
	if (session.ticks % PROGRESS_SAVE_TICKS === 0 && !session.paused) await SaveEpisodeProgress(session);
	RefreshPanel(session);
}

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

	// being moved or a network hiccup also disconnects for a moment, discord reconnects by itself then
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

async function SaveEpisodeProgress(session: Session): Promise<void> {
	if (session.source.kind !== "episode") return;
	await SaveProgress(session.guildId, session.startedBy, session.source.id, Position(session), session.source.durationSeconds).catch(() => null);
}

// two starts at once would share one voice connection, and the second would destroy it
const StartInOrder = InOrder();

export const StartRadio = (channel: VoiceBasedChannel, member: GuildMember, source: RadioSource, startAt = 0): Promise<Problem | null> =>
	StartInOrder(channel.guild.id, () => StartRadioNow(channel, member, source, startAt));

async function StartRadioNow(channel: VoiceBasedChannel, member: GuildMember, source: RadioSource, startAt: number): Promise<Problem | null> {
	if (sessions.get(channel.guild.id)?.channelId !== channel.id) await StopRadio(channel.guild.id);
	let session = sessions.get(channel.guild.id);

	if (session) {
		await SaveEpisodeProgress(session);
		// an episode isn't kept, going back to it would start it over
		if (session.source.kind !== "episode" && session.source.id !== source.id) session.previous = session.source;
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

async function PostPanel(session: Session, channel: VoiceBasedChannel): Promise<void> {
	const old = session.panel;
	session.panel = null;
	await old?.delete().catch(() => null);

	session.panel = await channel.send(BuildPanel(session)).catch(() => null);
	MarkPanelShown(session);
}

async function StopWithNotice(session: Session, why: string): Promise<void> {
	const channel = session.panel?.channel;
	await StopRadio(session.guildId);
	if (!channel?.isSendable()) return;

	const notice = new EmbedBuilder().setColor(COLORS.warning).setDescription(`The radio stopped. ${why}`);
	await channel.send({ embeds: [notice] }).catch(() => null);
}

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

const SLEEP_STEPS_MINUTES = [30, 60, 90];

export function NextSleepMinutes(remainingMs: number | null): number | null {
	if (remainingMs === null) return SLEEP_STEPS_MINUTES[0];
	// a minute of slack, so pressing it again right after 30 goes to 60 and not 30 again
	return SLEEP_STEPS_MINUTES.find((minutes) => minutes * MINUTE_MS > remainingMs + MINUTE_MS) ?? null;
}

export function ChangeVolume(session: Session, up: boolean): void {
	const next = session.volume + (up ? VOLUME_STEP : -VOLUME_STEP);
	session.volume = Math.round(Clamp(next, VOLUME_STEP, MAX_VOLUME) * 10) / 10;
	session.resource?.volume?.setVolume(session.volume);
}

export async function SeekTo(session: Session, seconds: number): Promise<number> {
	if (session.source.kind !== "episode") return 0;
	const target = Clamp(seconds, 0, session.source.durationSeconds - 5);

	if (session.paused) {
		session.pausedAt = target;
		return target;
	}
	await PlayFrom(session, target);
	return target;
}

export async function CheckControl(interaction: GuildCommandInteraction | GuildButtonInteraction, session: Session): Promise<boolean> {
	const member = interaction.member;
	if (member.voice.channelId === session.channelId || (await IsStaff(member))) return true;
	await Respond(interaction, Fail(`Join <#${session.channelId}> to control the radio.`));
	return false;
}

export const CountListeners = (channel: VoiceBasedChannel | null | undefined): number => channel?.members.filter((member) => !member.user.bot).size ?? 0;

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
