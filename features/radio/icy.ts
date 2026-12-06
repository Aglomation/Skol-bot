import { pipeline, Readable, Transform, type TransformCallback } from "node:stream";
import { USER_AGENT } from "../../utils/format.js";

/**
 * Takes the song titles out of a web radio stream
 * Asked for with "Icy-MetaData: 1", the server puts a small text block ("StreamTitle='Artist - Song';") after every
 * metaint bytes of audio. The blocks are removed so only the audio goes on to ffmpeg
 */
class IcyStripper extends Transform {
	private audioLeft: number;
	private metaLeft = -1;
	private meta: Buffer[] = [];

	constructor(
		private readonly metaInterval: number,
		private readonly onTitle: (title: string) => void,
	) {
		super();
		this.audioLeft = metaInterval;
	}

	override _transform(chunk: Buffer, _encoding: BufferEncoding, done: TransformCallback): void {
		let offset = 0;

		while (offset < chunk.length) {
			if (this.metaLeft === -1 && this.audioLeft > 0) {
				const take = Math.min(this.audioLeft, chunk.length - offset);
				this.push(chunk.subarray(offset, offset + take));
				offset += take;
				this.audioLeft -= take;
			} else if (this.metaLeft === -1) {
				// one byte says how long the block is, in 16 byte steps (0 is no block this time)
				this.metaLeft = chunk[offset] * 16;
				offset++;
				this.meta = [];
				if (this.metaLeft === 0) this.StartAudio();
			} else {
				const take = Math.min(this.metaLeft, chunk.length - offset);
				this.meta.push(chunk.subarray(offset, offset + take));
				offset += take;
				this.metaLeft -= take;
				if (this.metaLeft === 0) {
					this.ReadMeta(Buffer.concat(this.meta));
					this.StartAudio();
				}
			}
		}

		done();
	}

	private StartAudio(): void {
		this.metaLeft = -1;
		this.audioLeft = this.metaInterval;
	}

	private ReadMeta(block: Buffer): void {
		// most stations send utf-8, older ones latin-1, which shows up as broken characters when read as utf-8
		const utf8 = block.toString("utf8");
		const text = utf8.includes("�") ? block.toString("latin1") : utf8;
		const title = /StreamTitle='(.*?)';/s.exec(text)?.[1]?.replace(/\0/g, "").trim();
		if (title) this.onTitle(title);
	}
}

/** The station answered with an error or not at all (it is down), so there is nothing to fall back to */
export class StationError extends Error {}

const ANSWER_TIMEOUT_MS = 15 * 1000;

/**
 * A station that is down often sends a web page instead, ffmpeg can't play that
 * When SR has a disruption, every stream of theirs is sent on to their backup page sverigesradio.se/reserv
 */
export function CheckIsAudio(response: Pick<Response, "url" | "headers" | "body">): void {
	if (/sverigesradio\.se\/reserv/i.test(response.url)) {
		response.body?.cancel().catch(() => null);
		throw new StationError("Sveriges Radio has a disruption right now");
	}
	if (/^text\/html/i.test(response.headers.get("content-type") ?? "")) {
		response.body?.cancel().catch(() => null);
		throw new StationError("The station sent a web page instead of audio, it's probably down");
	}
}

/**
 * Opens a web radio stream
 * @returns The audio without the title blocks, onTitle is called every time the song changes
 */
export async function OpenIcyStream(url: string, signal: AbortSignal, onTitle: (title: string) => void): Promise<Readable> {
	// a station that never answers would leave the radio waiting forever, the timer only covers the answer and not the audio after it
	const noAnswer = new AbortController();
	const timer = setTimeout(() => noAnswer.abort(), ANSWER_TIMEOUT_MS);
	let response: Response;
	try {
		response = await fetch(url, { headers: { "Icy-MetaData": "1", "User-Agent": USER_AGENT }, signal: AbortSignal.any([signal, noAnswer.signal]) });
	} catch (error) {
		if (noAnswer.signal.aborted && !signal.aborted) throw new StationError("The station didn't answer");
		throw error;
	} finally {
		clearTimeout(timer);
	}
	if (!response.ok || !response.body) throw new StationError(`The station answered ${response.status}`);
	CheckIsAudio(response);

	const audio = Readable.fromWeb(response.body as import("node:stream/web").ReadableStream);
	const metaInterval = Number(response.headers.get("icy-metaint"));
	if (!metaInterval) return audio;

	let lastTitle = "";
	const stripper = new IcyStripper(metaInterval, (title) => {
		if (title === lastTitle) return;
		lastTitle = title;
		onTitle(title);
	});

	// pipeline passes an error of the download on, so the player sees that the stream broke
	pipeline(audio, stripper, () => null);
	return stripper;
}
