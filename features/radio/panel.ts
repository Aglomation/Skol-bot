import type { ActionRowBuilder } from "discord.js";
import { ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import { Row } from "../../utils/components.js";
import { MINUTE_MS } from "../../utils/duration.js";
import { COLORS } from "../../utils/embeds.js";
import { Cut, DiscordTime } from "../../utils/format.js";
import type { Session } from "./session.js";
import { Position } from "./session.js";

export const RADIO_BUTTON_ID = "radio";
export const RADIO_COLOR = COLORS.sky;
export const SKIP_SECONDS = 30;
const PROGRESS_BAR_LENGTH = 16;
const MAX_BUTTON_URL_LENGTH = 512;

export function FormatClock(totalSeconds: number): string {
	const seconds = Math.max(0, Math.floor(totalSeconds));
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	const rest = String(seconds % 60).padStart(2, "0");
	return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

const SafeUrl = (url: string | null | undefined): string | null => (url && /^https?:\/\/\S+$/.test(url) && url.length < 500 ? url : null);

function ProgressBar(position: number, duration: number): string {
	const filled = Math.min(PROGRESS_BAR_LENGTH - 1, Math.floor((position / duration) * PROGRESS_BAR_LENGTH));
	return `\`${FormatClock(position)}\` ${"━".repeat(filled)}●${"─".repeat(PROGRESS_BAR_LENGTH - 1 - filled)} \`${FormatClock(duration)}\``;
}

// in minutes because a footer can't show discord's <t:> times
function SleepText(session: Session): string {
	if (!session.sleepAt) return "";
	return ` · 💤 ${Math.max(1, Math.ceil((session.sleepAt - Date.now()) / MINUTE_MS))} min`;
}

export function BuildEmbed(session: Session): EmbedBuilder {
	const { source, nowPlaying } = session;
	const embed = new EmbedBuilder()
		.setColor(RADIO_COLOR)
		.setFooter({ text: `${session.paused ? "Paused" : "Playing"} · Volume ${Math.round(session.volume * 100)}%${SleepText(session)}` });

	if (source.kind === "episode") {
		const description = source.description ? `${Cut(source.description, 300)}\n\n` : "";
		return embed
			.setAuthor({ name: source.program })
			.setTitle(Cut(source.name, 256))
			.setURL(SafeUrl(source.pageUrl))
			.setThumbnail(SafeUrl(source.image))
			.setDescription(`${description}${ProgressBar(Position(session), source.durationSeconds)}`);
	}

	const lines = [
		nowPlaying.title && nowPlaying.program ? nowPlaying.program : null,
		nowPlaying.next ? `-# Next: ${nowPlaying.next}${nowPlaying.nextAt ? ` ${DiscordTime(nowPlaying.nextAt, "t")}` : ""}` : null,
	].filter(Boolean);

	return embed
		.setAuthor({ name: Cut(source.name, 200), iconURL: SafeUrl(source.image) ?? undefined })
		.setTitle(Cut(nowPlaying.title ?? nowPlaying.program ?? "Live", 256))
		.setThumbnail(SafeUrl(nowPlaying.image) ?? SafeUrl(source.image))
		.setDescription(lines.length > 0 ? lines.join("\n") : null);
}

const Button = (action: string, emoji: string, style = ButtonStyle.Secondary, label?: string) => {
	const button = new ButtonBuilder().setCustomId(`${RADIO_BUTTON_ID}:${action}`).setEmoji(emoji).setStyle(style);
	return label ? button.setLabel(label) : button;
};

function BuildButtons(session: Session): ActionRowBuilder<ButtonBuilder>[] {
	const pause = Button("pause", session.paused ? "▶️" : "⏸️", ButtonStyle.Primary);
	const volume = [Button("volumedown", "🔉"), Button("volumeup", "🔊")];
	const stop = Button("stop", "✖️", ButtonStyle.Danger);
	const sleep = Button("sleep", "💤", session.sleepAt ? ButtonStyle.Primary : ButtonStyle.Secondary);

	if (session.source.kind === "episode") {
		return [
			Row(Button("back", "⏪", ButtonStyle.Secondary, `${SKIP_SECONDS}s`), pause, Button("forward", "⏩", ButtonStyle.Secondary, `${SKIP_SECONDS}s`), stop),
			Row(...volume, sleep),
		];
	}

	const extras = [Button("songs", "🎶"), sleep];
	const song = session.nowPlaying.title;
	if (song) extras.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("Spotify").setURL(SpotifySearch(song)));
	if (session.previous) extras.push(Button("previous", "↩️", ButtonStyle.Secondary, Cut(session.previous.name, 40)));

	return [Row(pause, ...volume, Button("favorite", "⭐"), stop), Row(...extras)];
}

export function BuildPanel(session: Session) {
	return { content: "", embeds: [BuildEmbed(session)], components: BuildButtons(session) };
}

const Rendered = (panel: ReturnType<typeof BuildPanel>): string => JSON.stringify([panel.embeds, panel.components]);

export function RefreshPanel(session: Session): void {
	const panel = BuildPanel(session);
	const rendered = Rendered(panel);
	if (!session.panel || rendered === session.lastPanel) return;

	session.lastPanel = rendered;
	session.panelEdit = session.panelEdit.then(() => session.panel?.edit(panel)).catch(() => null);
}

export function MarkPanelShown(session: Session): void {
	session.lastPanel = Rendered(BuildPanel(session));
}

export function SpotifySearch(title: string): string {
	const base = "https://open.spotify.com/search/";
	let query = "";
	// encodeURIComponent throws on half an emoji, the buffer replaces those
	for (const letter of Buffer.from(title.slice(0, 100)).toString()) {
		const next = encodeURIComponent(letter);
		if (base.length + query.length + next.length > MAX_BUTTON_URL_LENGTH) break;
		query += next;
	}
	return `${base}${query}`;
}
