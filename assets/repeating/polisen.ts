import fs from "node:fs/promises";
import path from "node:path";
import axios from "axios";
import type { Client, TextChannel } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, Colors, EmbedBuilder, PermissionFlagsBits } from "discord.js";
import { FindAllNonNullKeysConfig } from "../../utils/configManager.js";

const CACHE_DIR = "./cache";
const CACHE_FILE = path.join(CACHE_DIR, "polisen.json");
const API_URL = "https://polisen.se/api/events";
export const POLISEN_BASE_URL = "https://polisen.se";
export const POLISEN_ICON_URL = "https://polisen.se/images/icons/favicon-32x32.png";

const POLL_INTERVAL_MS = 60 * 1000;

// police events are never posted from this bot account
const SKIPPED_BOT_ID = "1499931865723830392";

// Who polisen.se can contact if the bot causes trouble, it comes from POLISEN_CONTACT in the .env
// It is read when it's used, the .env is only loaded after the imports
const GetUserAgent = (): string => {
    const contact = process.env.POLISEN_CONTACT;
    return contact ? `LBS Discord bot (${contact})` : "LBS Discord bot";
};

export interface PolisenEvent {
    id: number; // 645957
    datetime: string; // "2026-07-02 11:57:10 +02:00"
    name: string; // "2 juli 11.31, Brand, Nyköping"
    summary: string; // "Brand i flerbostadshus, Nyköping"
    url: string; // "/aktuellt/handelser/2026/juli/2/2-juli-11.31-brand-nykoping/"
    type: string; // "Brand"
    location: {
        name: string; // "Södermanlands län"
        gps: string; // "59.033635,16.75189"
    };
}

type EventMessage = { embeds: EmbedBuilder[]; components: ActionRowBuilder<ButtonBuilder>[] };

// only the newest are kept, otherwise the cache grows forever
const MAX_CACHED_EVENTS = 2000;

// more "updated" events than this in one check means something went wrong, posting them all would spam
const MAX_UPDATES_PER_TICK = 10;

const DAY_MS = 24 * 60 * 60 * 1000;

const SWEDISH_MONTHS = ["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"];

/**
 * Reads the datetime of an event ("2026-10-07 18:30:20 +02:00")
 * Not every runtime reads that format, so it is turned into ISO 8601 first
 */
export function ParsePolisenTime(datetime: string): Date {
    return new Date(datetime.replace(" ", "T").replace(" ", ""));
}

/**
 * When the event happened, that is in the name ("7 oktober 16.33, Trafikolycka, Uppsala")
 * The datetime of the event is when it was published
 * @returns null if the name has no time in it
 */
export function GetEventTime(event: PolisenEvent): Date | null {
    const match = event.name.match(/^(\d{1,2}) (\p{L}+) (\d{1,2})\.(\d{2})/u);
    const month = SWEDISH_MONTHS.indexOf(match?.[2].toLowerCase() ?? "");
    if (!match || month === -1) return null;

    const published = ParsePolisenTime(event.datetime);
    const offset = event.datetime.slice(-6); // "+02:00"
    const at = (year: number) => new Date(
        `${year}-${String(month + 1).padStart(2, "0")}-${match[1].padStart(2, "0")}T${match[3].padStart(2, "0")}:${match[4]}:00${offset}`,
    );

    // it happened before it was published, so one that comes out later is from the year before (published on new years)
    const publishedYear = Number(event.datetime.slice(0, 4));
    let time = at(publishedYear);
    if (time.getTime() > published.getTime() + DAY_MS) time = at(publishedYear - 1);

    return Number.isNaN(time.getTime()) ? null : time;
}

// summaries of these are put behind a spoiler
const HIDE_TYPES = [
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
    "våld"
];
const HIDE_TYPES_REGEX = new RegExp(`\\b(${HIDE_TYPES.join("|")})\\b`, "i");

/**
 * The url of an event is a path on polisen.se, it is put after the host so it can't be anything else (like "@other.site")
 */
export function IsEventPath(url: unknown): url is string {
    return typeof url === "string" && /^\/[^\s\\]*$/.test(url) && !url.startsWith("//");
}

let isProcessing = false;

/**
 * The events from earlier checks, newest first, the "Läs mer" button reads them too
 * @returns an empty list if the file doesn't exist or is broken
 */
export async function LoadPolisenCache(): Promise<PolisenEvent[]> {
    try {
        await fs.mkdir(CACHE_DIR, { recursive: true });
        const data = await fs.readFile(CACHE_FILE, "utf-8");
        return JSON.parse(data);
    } catch {
        return [];
    }
}

async function SaveCache(data: PolisenEvent[]): Promise<void> {
    // written to another file first and then renamed, so the button never reads a half written cache
    const tempFile = `${CACHE_FILE}.tmp`;
    await fs.writeFile(tempFile, JSON.stringify(data, null, 0));
    await fs.rename(tempFile, CACHE_FILE);
}

function CreateEventMessage(item: PolisenEvent, isUpdate: boolean): EventMessage {
    const isHiddenType = HIDE_TYPES_REGEX.test(item.type);
    const summary = isHiddenType ? `||${item.summary}||` : item.summary;

    const embed = new EmbedBuilder()
        .setTitle(item.name)
        .setColor(isUpdate ? Colors.DarkAqua : Colors.Aqua)
        .setAuthor({
            name: "Polisen.se",
            url: POLISEN_BASE_URL,
            iconURL: POLISEN_ICON_URL
        })
        .setDescription(isUpdate ? `**Uppdaterad!**\n${summary}` : summary)
        .setFooter({ text: "Publicerad" })
        .setTimestamp(ParsePolisenTime(item.datetime));

    if (IsEventPath(item.url)) embed.setURL(`${POLISEN_BASE_URL}${item.url}`);

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setLabel("Läs mer")
            .setEmoji("📰")
            .setStyle(ButtonStyle.Primary)
            .setCustomId(`poliseninfo:${item.id}`)
    );

    return { embeds: [embed], components: [row] };
}

// the api can list the same event twice
function RemoveDuplicates(events: PolisenEvent[]): PolisenEvent[] {
    const seen = new Set<number>();
    return events.filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
    });
}

/**
 * Sorts the api events into new ones and updated ones
 * The newest cached event that is still in the api is the anchor, a known event above it was bumped to the top, so it was updated
 */
function SortEvents(apiEvents: PolisenEvent[], cachedEvents: PolisenEvent[]) {
    const apiIds = new Set(apiEvents.map((e) => e.id));
    const cachedIds = new Set(cachedEvents.map((e) => e.id));

    const anchorEvent = cachedEvents.find((e) => apiIds.has(e.id));
    const anchorIndex = anchorEvent ? apiEvents.findIndex((e) => e.id === anchorEvent.id) : -1;

    const newEvents: PolisenEvent[] = [];
    const updatedEvents: PolisenEvent[] = [];
    apiEvents.forEach((item, i) => {
        if (!cachedIds.has(item.id)) newEvents.push(item);
        else if (anchorIndex !== -1 && i < anchorIndex) updatedEvents.push(item);
    });

    return { newEvents, updatedEvents };
}

async function FetchEvents(): Promise<PolisenEvent[] | null> {
    const data = await axios.get(API_URL, {
        headers: { "User-Agent": GetUserAgent() },
    }).then((res) => res.data).catch((err) => {
        console.error("Error fetching polisen data:", err.message);
        return null;
    });

    return Array.isArray(data) ? data : null;
}

async function CheckForEvents(client: Client) {
    const fetched = await FetchEvents();
    if (!fetched) return;

    const apiEvents = RemoveDuplicates(fetched);
    const cachedEvents = await LoadPolisenCache();
    // the first check only fills the cache, otherwise every event in the api would be posted at once
    const isFirstCheck = cachedEvents.length === 0;

    const { newEvents, updatedEvents } = SortEvents(apiEvents, cachedEvents);

    if (updatedEvents.length > MAX_UPDATES_PER_TICK) {
        console.warn(`${updatedEvents.length} items flagged as updated. Skipping`);
        updatedEvents.length = 0;
    }

    // Saved before sending, if something goes wrong halfway the events count as seen
    // The other way around the same events would be posted again every minute
    const apiIds = new Set(apiEvents.map((e) => e.id));
    const olderEvents = cachedEvents.filter((e) => !apiIds.has(e.id));
    await SaveCache([...apiEvents, ...olderEvents].slice(0, MAX_CACHED_EVENTS));

    if (isFirstCheck) return;

    // the api lists the newest first, reversed so they are posted in the order they happened
    for (const item of newEvents.reverse()) {
        console.log(`New item found: ${item.id} - ${item.summary}`);
        await SendEvent(client, item, false);
    }

    for (const item of updatedEvents.reverse()) {
        console.log(`Item updated (bumped to top): ${item.id}`);
        await SendEvent(client, item, true);
    }
}

const repeating: Repeating = {
    data: {
        immediate: true,
        repeating: true,
        time: POLL_INTERVAL_MS,
        clockTime: null,
    },
    async execute(client: Client) {
        if (client?.user?.id === SKIPPED_BOT_ID) return;
        if (isProcessing) {
            console.log("Polisen check skipped: Previous check is still running.");
            return;
        }

        isProcessing = true;
        try {
            await CheckForEvents(client);
        } finally {
            isProcessing = false;
        }
    },
};

// one broken event must not stop the others from being posted
async function SendEvent(client: Client, item: PolisenEvent, isUpdate: boolean) {
    try {
        await SendToPoliceChannels(client, CreateEventMessage(item, isUpdate));
    } catch (error) {
        console.error(`Could not post event ${item.id}:`, error);
    }
}

async function SendToPoliceChannels(client: Client, message: EventMessage) {
    const servers = await FindAllNonNullKeysConfig("policeChannel");

    for (const server of servers) {
        const channelId = server.policeChannel as string;
        const channel = client.channels.cache.get(channelId) as TextChannel | undefined;

        if (!client?.user || !channel?.permissionsFor(client.user)?.has(PermissionFlagsBits.SendMessages)) continue;

        await channel.send(message).catch((err) => {
            console.error(`Failed to send message to channel ${channelId}:`, err);
        });
    }
}

export default repeating;
