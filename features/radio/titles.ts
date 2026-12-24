import { Download, USER_AGENT } from "../../utils/http.js";

const PREFIX = /^(now playing|now on air|on air|nu spelas|playing)\s*[:-]\s*/i;
const PLACEHOLDERS = /^(now playing info goes here|unknown|untitled|no title|live|n\/a|null|undefined)$/i;

const Letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export function CleanTitle(title: string | null | undefined, stationName: string): string | null {
	const cleaned = (title ?? "").replace(/\s+/g, " ").trim().replace(PREFIX, "").trim();
	if (!/[\p{L}\p{N}]/u.test(cleaned) || PLACEHOLDERS.test(cleaned)) return null;

	// "Radio Trelleborg" on Radio Trelleborg 92.8 FM is the station, not a song
	const letters = Letters(cleaned);
	if (letters.length >= 4 && Letters(stationName).includes(letters)) return null;
	return cleaned;
}

function ParseSevenHtml(html: string): string | null {
	const body = /<body>([\s\S]*?)<\/body>/i.exec(html)?.[1];
	if (!body) return null;
	// "listeners,status,peak,max,unique,bitrate,song", and the song can have commas of its own
	const fields = body.split(",");
	return fields.length >= 7 ? fields.slice(6).join(",").trim() || null : null;
}

// old Shoutcast servers only show their pages to browsers, everyone else gets the audio
const BROWSER_AGENT = `Mozilla/5.0 (compatible; ${USER_AGENT})`;

export async function GetShoutcastTitle(streamUrl: string): Promise<string | null> {
	try {
		const { origin } = new URL(streamUrl);
		const response = await Download<string>(`${origin}/7.html`, {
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
