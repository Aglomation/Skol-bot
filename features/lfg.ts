import type { ActionRowBuilder, Client, GuildTextBasedChannel } from "discord.js";
import { ButtonBuilder, ButtonStyle, EmbedBuilder, RESTJSONErrorCodes } from "discord.js";
import { Tally } from "../utils/arrays.js";
import { FetchMessageChannel } from "../utils/channels.js";
import type { Choice } from "../utils/choices.js";
import { FindChoices, ToChoice } from "../utils/choices.js";
import { Row } from "../utils/components.js";
import { DAY_MS, HOUR_MS, MINUTE_MS, ParseDuration } from "../utils/duration.js";
import { COLORS } from "../utils/embeds.js";
import { IsDiscordError } from "../utils/errorText.js";
import { DiscordTime, Mentions, TimeAndLeft } from "../utils/format.js";
import { CreateJsonStore } from "../utils/jsonStore.js";
import { ParseSwedenTime } from "../utils/swedenTime.js";

export const LFG_BUTTON_ID = "lfg";

export const REMIND_BEFORE_MS = 10 * MINUTE_MS;
const END_AFTER_MS = 3 * HOUR_MS;

const KEEP_CLOSED_MS = 7 * DAY_MS;
const MAX_LISTED = 40;
const MAX_PINGED = 60;

const DEFAULT_GAMES = [
	"Minecraft",
	"Valorant",
	"League of Legends",
	"Counter-Strike 2",
	"Fortnite",
	"Rocket League",
	"Overwatch 2",
	"Apex Legends",
	"Among Us",
	"Mario Kart",
];

type LfgStatus = "open" | "started" | "ended" | "cancelled";
export type Signup = "join" | "maybe" | "leave";
type SignupOutcome = "going" | "waitlist" | "maybe" | "left";

export type LfgSession = {
	id: string;
	guildId: string;
	channelId: string;
	hostId: string;
	game: string;
	note: string | null;
	startsAt: number;
	maxPlayers: number | null;
	going: string[];
	maybe: string[];
	waitlist: string[];
	status: LfgStatus;
	remindedAt: number | null;
	startedAt: number | null;
	closedAt: number | null;
	createdAt: number;
};

const store = CreateJsonStore<{ sessions: LfgSession[] }>("./cache/lfg.json", () => ({ sessions: [] }));

export const SaveSessions = (): Promise<void> => store.Save();

export async function GetSessions(guildId?: string): Promise<LfgSession[]> {
	return (await store.Get()).sessions.filter((session) => !guildId || session.guildId === guildId);
}

export async function GetSession(id: string): Promise<LfgSession | null> {
	return (await GetSessions()).find((session) => session.id === id) ?? null;
}

export async function AddSession(session: LfgSession): Promise<void> {
	(await store.Get()).sessions.push(session);
	await SaveSessions();
}

async function ForgetSession(session: LfgSession): Promise<void> {
	const data = await store.Get();
	data.sessions = data.sessions.filter((other) => other !== session);
	await SaveSessions();
}

async function CloseSession(session: LfgSession, status: "ended" | "cancelled", now = Date.now()): Promise<void> {
	session.status = status;
	session.closedAt = now;
	await SaveSessions();
}

export const IsActive = (session: LfgSession) => session.status === "open" || session.status === "started";

export async function GetUpcoming(guildId: string): Promise<LfgSession[]> {
	return (await GetSessions(guildId)).filter(IsActive).sort((a, b) => a.startsAt - b.startsAt);
}

export async function GetGameChoices(guildId: string, typed: string): Promise<Choice[]> {
	const known = Tally((await GetSessions(guildId)).map(({ game }) => game)).map(([game]) => game);
	return FindChoices([...new Set([...known, ...DEFAULT_GAMES])], typed, (game) => game, (game) => ToChoice(game));
}

const IsFull = ({ maxPlayers, going }: LfgSession): boolean => maxPlayers !== null && going.length >= maxPlayers;

export const SlotsText = ({ maxPlayers, going }: LfgSession): string => (maxPlayers === null ? `${going.length}` : `${going.length}/${maxPlayers}`);

export function ApplySignup(session: LfgSession, userId: string, choice: Signup): { outcome: SignupOutcome; promoted: string | null } {
	if (choice === "join" && session.going.includes(userId)) return { outcome: "going", promoted: null };
	if (choice === "join" && session.waitlist.includes(userId)) return { outcome: "waitlist", promoted: null };

	const hadSpot = session.going.includes(userId);
	session.going = session.going.filter((id) => id !== userId);
	session.maybe = session.maybe.filter((id) => id !== userId);
	session.waitlist = session.waitlist.filter((id) => id !== userId);

	let outcome: SignupOutcome = "left";

	if (choice === "join") {
		if (IsFull(session)) {
			session.waitlist.push(userId);
			outcome = "waitlist";
		} else {
			session.going.push(userId);
			outcome = "going";
		}
	} else if (choice === "maybe") {
		session.maybe.push(userId);
		outcome = "maybe";
	}

	let promoted: string | null = null;
	if (hadSpot && outcome !== "going" && session.waitlist.length > 0) {
		promoted = session.waitlist.shift() as string;
		session.going.push(promoted);
	}

	return { outcome, promoted };
}

function List(ids: string[]): string {
	if (ids.length === 0) return "Nobody yet";

	const shown = Mentions(ids.slice(0, MAX_LISTED), "\n");
	return ids.length > MAX_LISTED ? `${shown}\n+${ids.length - MAX_LISTED} more` : shown;
}

export function BuildEmbed(session: LfgSession): EmbedBuilder {
	const isFull = IsFull(session);
	const colors: Record<LfgStatus, number> = { open: isFull ? COLORS.orange : COLORS.success, started: COLORS.info, ended: COLORS.grey, cancelled: COLORS.error };
	const footers: Record<LfgStatus, string | null> = {
		open: isFull ? "Full, press I'm in to join the waitlist" : null,
		started: "Started, you can still join",
		ended: "Over",
		cancelled: "Cancelled",
	};

	const embed = new EmbedBuilder()
		.setTitle(session.game)
		.setColor(colors[session.status])
		.setDescription(
			[
				`**When:** ${TimeAndLeft(session.startsAt, "F")}`,
				`**Host:** <@${session.hostId}>`,
				...(session.note ? ["", session.note] : []),
			].join("\n"),
		)
		.addFields({ name: `Going (${SlotsText(session)})`, value: List(session.going), inline: true });

	if (session.waitlist.length > 0) embed.addFields({ name: `Waitlist (${session.waitlist.length})`, value: List(session.waitlist), inline: true });
	if (session.maybe.length > 0) embed.addFields({ name: `Maybe (${session.maybe.length})`, value: List(session.maybe), inline: true });

	const footer = footers[session.status];
	return embed.setFooter(footer ? { text: footer } : null);
}

export function BuildRows(session: LfgSession): ActionRowBuilder<ButtonBuilder>[] {
	if (!IsActive(session)) return [];

	const row = Row(
		new ButtonBuilder().setCustomId(`${LFG_BUTTON_ID}:join`).setLabel("I'm in").setStyle(ButtonStyle.Success),
		new ButtonBuilder().setCustomId(`${LFG_BUTTON_ID}:maybe`).setLabel("Maybe").setStyle(ButtonStyle.Secondary),
		new ButtonBuilder().setCustomId(`${LFG_BUTTON_ID}:leave`).setLabel("Out").setStyle(ButtonStyle.Secondary),
	);

	if (session.status === "open") {
		row.addComponents(new ButtonBuilder().setCustomId(`${LFG_BUTTON_ID}:start`).setLabel("Start now").setStyle(ButtonStyle.Primary));
	}

	row.addComponents(new ButtonBuilder().setCustomId(`${LFG_BUTTON_ID}:cancel`).setLabel("Cancel").setStyle(ButtonStyle.Danger));
	return [row];
}

// null if the channel is gone, undefined if discord couldn't be asked
async function GetChannel(client: Client, session: LfgSession): Promise<GuildTextBasedChannel | null | undefined> {
	try {
		return await FetchMessageChannel(client, session.channelId);
	} catch (error) {
		if (IsDiscordError(error, RESTJSONErrorCodes.UnknownChannel, RESTJSONErrorCodes.MissingAccess)) return null;
		console.error("Could not fetch the channel of a game session:", error);
		return undefined;
	}
}

// mentions in an embed don't notify anyone, so they are in the content
async function Say(channel: GuildTextBasedChannel, session: LfgSession, text: string, ids: string[]): Promise<void> {
	const pinged = ids.slice(0, MAX_PINGED);
	await channel
		.send({
			content: Mentions(pinged, " "),
			embeds: [new EmbedBuilder().setColor(COLORS.info).setDescription(text)],
			allowedMentions: { users: pinged },
			reply: { messageReference: session.id, failIfNotExists: false },
		})
		.catch((error) => console.error("Could not send the LFG message:", error));
}

async function RefreshMessage(client: Client, session: LfgSession): Promise<void> {
	const channel = await GetChannel(client, session);
	if (!channel) return;

	try {
		await channel.messages.edit(session.id, { embeds: [BuildEmbed(session)], components: BuildRows(session) });
	} catch (error) {
		if (IsDiscordError(error, RESTJSONErrorCodes.UnknownMessage)) await CloseSession(session, "ended");
		else console.error("Could not update the LFG message:", error);
	}
}

export async function StartSession(client: Client, session: LfgSession, now = Date.now()): Promise<void> {
	if (session.status !== "open") return;

	session.status = "started";
	session.startedAt = now;
	session.startsAt = Math.min(session.startsAt, now);
	await SaveSessions();

	const channel = await GetChannel(client, session);
	if (channel) {
		const maybeNote = session.maybe.length > 0 ? "\n-# Maybe? You can still join with the button." : "";
		await Say(channel, session, `Time to play **${session.game}**!${maybeNote}`, [...session.going, ...session.maybe]);
	}
	await RefreshMessage(client, session);
}

export async function CancelSession(client: Client, session: LfgSession, byId: string): Promise<void> {
	if (!IsActive(session)) return;
	// closed before anything else is awaited, so a second press can't tell everyone twice
	await CloseSession(session, "cancelled");

	const channel = await GetChannel(client, session);
	const others = [...session.going, ...session.waitlist].filter((id) => id !== byId);
	if (channel) await Say(channel, session, `**${session.game}** was cancelled by <@${byId}>.`, others);
}

export async function RemoveUserFromLfg(client: Client, guildId: string, userId: string): Promise<void> {
	let changed = false;
	for (const session of await GetSessions(guildId)) {
		if (session.hostId === userId) {
			await (await GetChannel(client, session))?.messages.delete(session.id).catch(() => null);
			await ForgetSession(session);
			continue;
		}

		if (![...session.going, ...session.maybe, ...session.waitlist].includes(userId)) continue;

		ApplySignup(session, userId, "leave");
		changed = true;
		if (IsActive(session)) await RefreshMessage(client, session);
	}

	if (changed) await SaveSessions();
}

export async function RunLfgTick(client: Client, now = Date.now()): Promise<void> {
	for (const session of await GetSessions()) {
		if (!IsActive(session)) {
			if (session.closedAt !== null && now - session.closedAt > KEEP_CLOSED_MS) await ForgetSession(session);
			continue;
		}

		if (!client.guilds.cache.has(session.guildId)) continue;

		const channel = await GetChannel(client, session);
		if (channel === undefined) continue;
		const missedWhileOffline = session.status === "open" && now >= session.startsAt + END_AFTER_MS;
		if (!channel || missedWhileOffline) {
			await CloseSession(session, "ended", now);
			continue;
		}

		if (session.status === "open" && now >= session.startsAt) {
			await StartSession(client, session, now);
			continue;
		}

		if (session.status === "open" && session.remindedAt === null && now >= session.startsAt - REMIND_BEFORE_MS) {
			session.remindedAt = now;
			await SaveSessions();

			const ids = [...session.going, ...session.maybe];
			const maybeNote = session.maybe.length > 0 ? "\n-# Maybe? Press **I'm in** if you're coming." : "";
			await Say(channel, session, `**${session.game}** starts ${DiscordTime(session.startsAt, "R")}!${maybeNote}`, ids);
			continue;
		}

		if (session.status === "started" && now >= (session.startedAt ?? session.startsAt) + END_AFTER_MS) {
			await CloseSession(session, "ended", now);
			await RefreshMessage(client, session);
		}
	}
}

export function ParseWhen(input: string, now = Date.now()): number | null {
	const text = input.trim().toLowerCase();
	if (text === "now" || text === "nu") return now;

	const relative = text.match(/^(?:in|om)\s+(.+)$/);
	if (!relative) return ParseSwedenTime(text, null, now);

	const duration = ParseDuration(relative[1]);
	return duration !== null && Number.isFinite(duration) ? now + duration : null;
}
