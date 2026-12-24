import type { TransformCallback } from "node:stream";
import { pipeline, Readable, Transform } from "node:stream";
import { USER_AGENT } from "../../utils/http.js";

// the server puts a text block ("StreamTitle='Artist - Song';") after every metaInterval bytes of audio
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
				// one byte says how long the block is in steps of 16, 0 is no block this time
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
		// older stations send latin-1, which has broken characters when read as utf-8
		const utf8 = block.toString("utf8");
		const text = utf8.includes("�") ? block.toString("latin1") : utf8;
		const title = /StreamTitle='(.*?)';/s.exec(text)?.[1]?.replace(/\0/g, "").trim();
		if (title) this.onTitle(title);
	}
}

export class StationError extends Error {}

const ANSWER_TIMEOUT_MS = 15 * 1000;

function CheckIsAudio(response: Pick<Response, "url" | "headers" | "body">): void {
	if (/sverigesradio\.se\/reserv/i.test(response.url)) {
		response.body?.cancel().catch(() => null);
		throw new StationError("Sveriges Radio has a disruption right now");
	}
	if (/^text\/html/i.test(response.headers.get("content-type") ?? "")) {
		response.body?.cancel().catch(() => null);
		throw new StationError("The station sent a web page instead of audio, it's probably down");
	}
}

export async function OpenIcyStream(url: string, signal: AbortSignal, onTitle: (title: string) => void): Promise<Readable> {
	// the timer is only for the answer, AbortSignal.timeout would cut off the audio after it too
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

	// unlike pipe(), pipeline passes an error of the download on to the player
	pipeline(audio, stripper, () => null);
	return stripper;
}
