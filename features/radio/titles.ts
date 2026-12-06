import axios from "axios";
import { USER_AGENT } from "../../utils/format.js";

// Song titles for the stations that have no API: cleaning up what the stream sends, and the status page of old Shoutcast servers

// what some stations put before every title
const PREFIX = /^(now playing|now on air|on air|nu spelas|playing)\s*[:-]\s*/i;
// titles that are left in the station software and say nothing
const PLACEHOLDERS = /^(now playing info goes here|unknown|untitled|no title|live|n\/a|null|undefined)$/i;

const Letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * The title a station sent, without the junk some of them send
 * @returns null for an empty, placeholder or "-" title, and for one that is only the station's own name
 */
export function CleanTitle(title: string | null | undefined, stationName: string): string | null {
	const cleaned = (title ?? "").replace(/\s+/g, " ").trim().replace(PREFIX, "").trim();
	if (!/[\p{L}\p{N}]/u.test(cleaned) || PLACEHOLDERS.test(cleaned)) return null;

	// "Radio Trelleborg" on Radio Trelleborg 92.8 FM is the station, not a song
	const letters = Letters(cleaned);
	if (letters.length >= 4 && Letters(stationName).includes(letters)) return null;
	return cleaned;
}

/** The song from the 7.html page of an old Shoutcast server: "listeners,status,peak,max,unique,bitrate,song" */
export function ParseSevenHtml(html: string): string | null {
	const body = /<body>([\s\S]*?)<\/body>/i.exec(html)?.[1];
	if (!body) return null;
	const fields = body.split(",");
	// the song can have commas of its own
	return fields.length >= 7 ? fields.slice(6).join(",").trim() || null : null;
}

// old Shoutcast servers only show their pages to browsers, everyone else gets the audio
const BROWSER_AGENT = `Mozilla/5.0 (compatible; ${USER_AGENT})`;

/**
 * Asks an old Shoutcast server what it plays, for the streams that fetch can't read the titles of ("ICY 200 OK")
 * @returns The title as the server has it, null if it has none or didn't answer
 */
export async function GetShoutcastTitle(streamUrl: string): Promise<string | null> {
	try {
		const { origin } = new URL(streamUrl);
		const response = await axios.get<string>(`${origin}/7.html`, {
			headers: { "User-Agent": BROWSER_AGENT },
			responseType: "text",
			timeout: 5000,
			maxContentLength: 10_000,
		});
		return ParseSevenHtml(response.data);
	} catch {
		return null;
	}
}
