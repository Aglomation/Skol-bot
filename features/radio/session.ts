import type { ChildProcess } from "node:child_process";
import type { AudioPlayer, AudioResource, VoiceConnection } from "@discordjs/voice";
import type { Message } from "discord.js";
import type { RadioSource } from "./catalog.js";

export type NowPlaying = { title: string | null; program: string | null; image: string | null; next: string | null; nextAt: number | null };
export type PlayedSong = { title: string; station: string; at: number };

export type Session = {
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
	// both are seconds into the episode
	offset: number;
	pausedAt: number;
	nowPlaying: NowPlaying;
	panel: Message | null;
	lastPanel: string;
	panelEdit: Promise<unknown>;
	restarts: number[];
	ticks: number;
	ticker: NodeJS.Timeout | null;
	emptyTimer: NodeJS.Timeout | null;
	sleepAt: number | null;
	sleepTimer: NodeJS.Timeout | null;
	songs: PlayedSong[];
	previous: RadioSource | null;
	titlesFromServer: boolean;
	stopping: boolean;
};

export const EMPTY_NOW_PLAYING: NowPlaying = { title: null, program: null, image: null, next: null, nextAt: null };

export function Position(session: Session): number {
	if (session.paused) return session.pausedAt;
	return session.offset + (session.resource?.playbackDuration ?? 0) / 1000;
}
