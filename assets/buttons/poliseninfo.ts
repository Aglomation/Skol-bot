import axios from "axios";
import * as cheerio from "cheerio";
import type { ButtonInteraction } from "discord.js";
import { EmbedBuilder, MessageFlags } from "discord.js";
import { Fail } from "../../utils/embeds.js";
import { GetEventTime, IsEventPath, LoadPolisenCache, POLISEN_BASE_URL, POLISEN_ICON_URL, ParsePolisenTime } from "../repeating/polisen.js";

const POLICE_BLUE = 0x005293;
const REQUEST_TIMEOUT_MS = 15000;

// the description can hold 4096 characters, the most of any part of an embed
const MAX_DESCRIPTION_LENGTH = 4000;

// a short line with a time in it is an update heading ("Uppdatering 14.30"), not part of the text
const MAX_HEADING_LENGTH = 20;
const UPDATE_HEADING_REGEX = /(?:Uppdatering(?:\s+\d{1,2}[:.]\d{2})?:?|\b\d{1,2}[:.]\d{2}\b)/i;

const BROWSER_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:148.0) Gecko/20100101 Firefox/148.0",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Accept-Encoding": "gzip, deflate, br",
    "Cache-Control": "no-cache",
    "Pragma": "no-cache",
    "Upgrade-Insecure-Requests": "1",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "none",
    "Sec-Fetch-User": "?1",
};

type EventDetails = { lastUpdated: string | null; mainContent: string; writer: string };

/**
 * Scrapes the individual event article for updates and details.
 */
async function ScrapeEventDetails(url: string): Promise<EventDetails> {
    const { data } = await axios.get(`${POLISEN_BASE_URL}${url}`, {
        timeout: REQUEST_TIMEOUT_MS,
        headers: BROWSER_HEADERS,
    });
    const $ = cheerio.load(data);
    const contentDiv = $("div.event-page.editorial-content").eq(0);

    const lastUpdated = contentDiv
        .find("span.text")
        .first()
        .text()
        .trim() || null;

    const mainContent = contentDiv
        .find("div.text-body.editorial-html")
        .first()
        .text()
        .trim() || "No additional details provided.";

    const writer = contentDiv
        .find("div.page-meta-data")
        .first()
        .find("dd")
        .first()
        .text()
        .trim() || "Okänd";

    return { lastUpdated, mainContent, writer };
}

/**
 * Formats the raw scraped text to make it readable for Discord embeds.
 */
function FormatMainContent(text: string): string {
    if (!text) return "";

    // single line breaks become blank lines, so the paragraphs are easier to tell apart
    const spaced = text.replace(/([^\n])\n([^\n])/g, "$1\n\n$2");

    return spaced
        .split("\n")
        .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return line;
            if (trimmed.length < MAX_HEADING_LENGTH && UPDATE_HEADING_REGEX.test(trimmed)) return `📝 **${trimmed}**`;
            return line;
        })
        .join("\n");
}

function TruncateText(text: string, maxLength: number): string {
    if (!text) return "";
    return text.length > maxLength ? `${text.substring(0, maxLength - 3)}...` : text;
}

const button: Button = {
    data: {
        customId: "poliseninfo",
    },
    async execute(interaction: ButtonInteraction): Promise<void> {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const id = parseInt(interaction.customId.split(":")[1], 10) || null;
        if (!id) {
            await interaction.editReply(Fail("Invalid event."));
            return;
        }

        const event = (await LoadPolisenCache()).find((cached) => cached.id === id);
        if (!event) {
            await interaction.editReply(Fail("Event not found, contact Vera."));
            return;
        }

        // the url comes from the api, it is only ever fetched as a path on polisen.se
        if (!IsEventPath(event.url)) {
            await interaction.editReply(Fail("This event has no page on **polisen.se**."));
            return;
        }

        // the api only has a summary, the rest is on the event page
        let details: EventDetails;
        try {
            details = await ScrapeEventDetails(event.url);
        } catch (error) {
            console.error("Could not get the polisen.se page:", error);
            await interaction.editReply(Fail("Couldn't reach **polisen.se**, try again later."));
            return;
        }
        const { lastUpdated, mainContent, writer } = details;

        // the time is in the name (with Swedish month names), the datetime of the event is when it was published
        const time = GetEventTime(event);

        const embed = new EmbedBuilder()
            .setTitle(event.name)
            .setURL(`${POLISEN_BASE_URL}${event.url}`)
            .setDescription(TruncateText(FormatMainContent(mainContent), MAX_DESCRIPTION_LENGTH))
            .addFields(
                { name: "Typ", value: event.type, inline: true },
                { name: "Plats", value: `[${event.location.name}](https://www.google.com/maps/search/${encodeURIComponent(event.location.name)})`, inline: true },
                { name: "Tid", value: time ? `<t:${Math.floor(time.getTime() / 1000)}:R>` : "Okänd", inline: true },
                { name: "Skribent", value: writer || "Okänd", inline: true },
            )
            .setColor(POLICE_BLUE)
            .setFooter({
                text: `${lastUpdated ? lastUpdated : "Polisen.se"} ・ Publicerad`,
                iconURL: POLISEN_ICON_URL,
            })
            .setTimestamp(ParsePolisenTime(event.datetime));

        // null clears text from an earlier version of the reply
        await interaction.editReply({
            content: null,
            embeds: [embed],
        });
    },
};

export default button;
