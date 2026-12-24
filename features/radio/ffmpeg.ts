import type { ChildProcess } from "node:child_process";
import { spawn } from "node:child_process";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream";

const FfmpegPath = () => process.env.FFMPEG_PATH || "ffmpeg";

export function StartFfmpeg(input: string | Readable, startAt: number): ChildProcess {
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
		// raw 16 bit stereo at 48000 Hz, what StreamType.Raw in player.ts expects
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
	// killing ffmpeg breaks the pipe, and a stream error nobody handles would crash the bot
	ffmpeg.stdin?.on("error", () => null);
	if (!fromUrl) pipeline(input, ffmpeg.stdin as NodeJS.WritableStream, () => null);
	return ffmpeg;
}
