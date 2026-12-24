import type { BaseMessageOptions, Client } from "discord.js";
import { ButtonBuilder, ButtonStyle, Colors, EmbedBuilder } from "discord.js";
import { Row } from "../utils/components.js";
import { FindAllNonNullKeysConfig } from "../utils/configManager.js";
import { DAY_MS } from "../utils/duration.js";
import { SafeError } from "../utils/errorText.js";
import { Download } from "../utils/http.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { SendToChannel } from "../utils/logChannel.js";
import { DateText, SwedishMonth } from "../utils/swedenTime.js";

export const POLISEN_URL = "https://polisen.se";
export const POLISEN_ICON = `${POLISEN_URL}/images/icons/favicon-32x32.png`;

export interface PolisenEvent {
	id: number;
	datetime: string; // when it was published, "2026-07-02 11:57:10 +02:00"
	name: string; // starts with when it happened, "2 juli 11.31, Brand, Nyköping"
	summary: string;
	url: string; // "/aktuellt/handelser/2026/juli/2/2-juli-11.31-brand-nykoping/"
	type: string;
	location: {
		name: string;
		gps: string; // "59.033635,16.75189"
	};
}

const MAX_SAVED_EVENTS = 2000;
const MAX_NEW_PER_CHECK = 10;
// more at once means the list changed shape, not that the police updated that many
const MAX_UPDATES_PER_CHECK = 10;

const DEV_BOT_ID = "1499931865723830392";

const HIDDEN_TYPES = [
	"rån",
	"inbrott",
	"misshandel",
	"skottlossning",
	"våldtäkt",
	"mord",
	"personskada",
	"explosion",
	"kroppskada",
	"sexualbrott",
	"sedlighetsbrott",
	"olaga hot",
	"människorov",
	"dråp",
	"våld",
];
const HIDDEN_TYPES_REGEX = new RegExp(`\\b(${HIDDEN_TYPES.join("|")})\\b`, "i");

const store = CreateJsonStore<PolisenEvent[]>("./cache/polisen.json", () => []);

export const FindPolisenEvent = async (id: number): Promise<PolisenEvent | null> => (await store.Get()).find((event) => event.id === id) ?? null;

// not every runtime can read their format, so it is turned into ISO 8601
export function ParsePolisenTime(datetime: string): Date {
	return new Date(datetime.replace(" ", "T").replace(" ", ""));
}

export function GetEventTime(event: PolisenEvent): Date | null {
	const [, day, monthName, hour, minute] = event.name.match(/^(\d{1,2}) (\p{L}+) (\d{1,2})\.(\d{2})/u) ?? [];
	const month = monthName ? SwedishMonth(monthName) : null;
	if (!month) return null;

	const offset = event.datetime.slice(-6); // "+02:00"
	const In = (year: number) => new Date(`${DateText({ year, month, day: Number(day) })}T${hour.padStart(2, "0")}:${minute}:00${offset}`);

	// published just after new year, then it happened the year before
	const year = Number(event.datetime.slice(0, 4));
	const time = In(year).getTime() > ParsePolisenTime(event.datetime).getTime() + DAY_MS ? In(year - 1) : In(year);

	return Number.isNaN(time.getTime()) ? null : time;
}

// it is put right after the host, where "@other.site" would lead to another site
export function IsEventPath(url: unknown): url is string {
	return typeof url === "string" && /^\/[^\s\\]*$/.test(url) && !url.startsWith("//");
}

async function FetchEvents(): Promise<PolisenEvent[] | null> {
	const contact = process.env.POLISEN_CONTACT;
	const userAgent = contact ? `LBS Discord bot (${contact})` : "LBS Discord bot";

	try {
		const { data } = await Download<unknown>(`${POLISEN_URL}/api/events`, { headers: { "User-Agent": userAgent } });
		return Array.isArray(data) ? data : null;
	} catch (error) {
		console.error("Could not get the events of polisen.se:", SafeError(error));
		return null;
	}
}

// both are newest first and an updated event moves to the top, so a known one above the first that stayed was updated
function FindNewAndUpdated(listed: PolisenEvent[], known: PolisenEvent[]) {
	const uniqueEvents = listed.filter(({ id }, index) => listed.findIndex((other) => other.id === id) === index);
	const listedIds = new Set(uniqueEvents.map(({ id }) => id));
	const knownIds = new Set(known.map(({ id }) => id));

	const stayed = known.find(({ id }) => listedIds.has(id));
	const above = stayed ? uniqueEvents.slice(0, uniqueEvents.findIndex(({ id }) => id === stayed.id)) : [];

	return {
		newEvents: uniqueEvents.filter(({ id }) => !knownIds.has(id)),
		updatedEvents: above.filter(({ id }) => knownIds.has(id)),
		eventsToSave: [...uniqueEvents, ...known.filter(({ id }) => !listedIds.has(id))].slice(0, MAX_SAVED_EVENTS),
	};
}

function BuildEventMessage(event: PolisenEvent, isUpdate: boolean): BaseMessageOptions {
	const summary = HIDDEN_TYPES_REGEX.test(event.type) ? `||${event.summary}||` : event.summary;

	const embed = new EmbedBuilder()
		.setTitle(event.name)
		.setURL(IsEventPath(event.url) ? `${POLISEN_URL}${event.url}` : null)
		.setDescription(isUpdate ? `**Uppdaterad!**\n${summary}` : summary)
		.setColor(isUpdate ? Colors.DarkAqua : Colors.Aqua)
		.setAuthor({ name: "Polisen.se", url: POLISEN_URL, iconURL: POLISEN_ICON })
		.setFooter({ text: "Publicerad" })
		.setTimestamp(ParsePolisenTime(event.datetime));

	const readMore = new ButtonBuilder().setLabel("Läs mer").setEmoji("📰").setStyle(ButtonStyle.Primary).setCustomId(`poliseninfo:${event.id}`);
	return { embeds: [embed], components: [Row(readMore)] };
}

async function PostEvent(client: Client, event: PolisenEvent, isUpdate: boolean): Promise<void> {
	console.log(`${isUpdate ? "Updated" : "New"} polisen event: ${event.id} - ${event.summary}`);
	try {
		const message = BuildEventMessage(event, isUpdate);
		for (const { policeChannel } of await FindAllNonNullKeysConfig("policeChannel")) await SendToChannel(client, policeChannel as string, message);
	} catch (error) {
		console.error(`Could not post event ${event.id}:`, SafeError(error));
	}
}

export async function CheckPolisen(client: Client): Promise<void> {
	if (client.user?.id === DEV_BOT_ID) return;

	const listed = await FetchEvents();
	if (!listed) return;

	const known = await store.Get();
	const { newEvents, updatedEvents, eventsToSave } = FindNewAndUpdated(listed, known);

	// saved before sending, otherwise the same events are posted again every minute if something goes wrong halfway
	await store.Save(eventsToSave);

	// the first check only fills the file, everything would look new
	if (known.length === 0) return;

	for (const event of newEvents.slice(0, MAX_NEW_PER_CHECK).reverse()) await PostEvent(client, event, false);

	if (updatedEvents.length > MAX_UPDATES_PER_CHECK) {
		console.warn(`${updatedEvents.length} polisen events look updated at once, skipping them.`);
		return;
	}
	for (const event of updatedEvents.reverse()) await PostEvent(client, event, true);
}
