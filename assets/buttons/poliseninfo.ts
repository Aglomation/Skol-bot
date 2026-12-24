import * as cheerio from "cheerio";
import type { ButtonInteraction } from "discord.js";
import { EmbedBuilder, MessageFlags } from "discord.js";
import type { PolisenEvent } from "../../features/polisen.js";
import { FindPolisenEvent, GetEventTime, IsEventPath, ParsePolisenTime, POLISEN_ICON, POLISEN_URL } from "../../features/polisen.js";
import { Fail } from "../../utils/embeds.js";
import { SafeError } from "../../utils/errorText.js";
import { Cut, DiscordTime } from "../../utils/format.js";
import { Download } from "../../utils/http.js";

type Article = { lastUpdated: string | null; text: string; writer: string };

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

const MAX_TEXT_LENGTH = 4000;

async function ReadArticle(event: PolisenEvent): Promise<Article> {
	const { data } = await Download<string>(`${POLISEN_URL}${event.url}`, { headers: BROWSER_HEADERS });
	const $ = cheerio.load(data);
	const content = $("div.event-page.editorial-content").first();
	const TextOf = (selector: string) => content.find(selector).first().text().trim();

	return {
		lastUpdated: TextOf("span.text") || null,
		text: TextOf("div.text-body.editorial-html") || "No additional details provided.",
		writer: content.find("div.page-meta-data").first().find("dd").first().text().trim() || "Okänd",
	};
}

// "Uppdatering 14.30" or "14.30"
const TIME_HEADING = /Uppdatering(?:\s+\d{1,2}[:.]\d{2})?:?|\b\d{1,2}[:.]\d{2}\b/i;
const MAX_HEADING_LENGTH = 20;

const FormatText = (text: string): string =>
	text
		.replace(/([^\n])\n([^\n])/g, "$1\n\n$2")
		.split("\n")
		.map((line) => {
			const heading = line.trim();
			return heading && heading.length < MAX_HEADING_LENGTH && TIME_HEADING.test(heading) ? `**${heading}**` : line;
		})
		.join("\n");

function BuildArticleEmbed(event: PolisenEvent, { lastUpdated, text, writer }: Article): EmbedBuilder {
	const time = GetEventTime(event);
	const place = event.location.name;

	return new EmbedBuilder()
		.setTitle(event.name)
		.setURL(`${POLISEN_URL}${event.url}`)
		.setDescription(Cut(FormatText(text), MAX_TEXT_LENGTH))
		.addFields(
			{ name: "Typ", value: event.type, inline: true },
			{ name: "Plats", value: `[${place}](https://www.google.com/maps/search/${encodeURIComponent(place)})`, inline: true },
			{ name: "Tid", value: time ? DiscordTime(time.getTime(), "R") : "Okänd", inline: true },
			{ name: "Skribent", value: writer, inline: true },
		)
		.setColor(0x005293)
		.setFooter({ text: `${lastUpdated ?? "Polisen.se"} ・ Publicerad`, iconURL: POLISEN_ICON })
		.setTimestamp(ParsePolisenTime(event.datetime));
}

const button: Button = {
	data: { customId: "poliseninfo" },

	async execute(interaction: ButtonInteraction) {
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		const event = await FindPolisenEvent(Number(interaction.customId.split(":")[1]));
		if (!event) {
			await interaction.editReply(Fail("That event is too old, I don't have it saved anymore."));
			return;
		}
		if (!IsEventPath(event.url)) {
			await interaction.editReply(Fail("This event has no page on **polisen.se**."));
			return;
		}

		const article = await ReadArticle(event).catch((error) => {
			console.error("Could not get the polisen.se page:", SafeError(error));
			return null;
		});
		await interaction.editReply(article ? { embeds: [BuildArticleEmbed(event, article)] } : Fail("Couldn't reach **polisen.se**, try again later."));
	},
};

export default button;
