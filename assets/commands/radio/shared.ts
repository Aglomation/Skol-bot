import type { AutocompleteInteraction, ChatInputCommandInteraction, GuildMember } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import type { RadioSource } from "../../../features/radio/catalog.js";
import { GetMemberCity } from "../../../features/breaks.js";
import { GetEpisodes, GetSrChannels, SearchWebStations } from "../../../features/radio/catalog.js";
import { GetListener } from "../../../features/radio/listeners.js";
import { GetNetworkStations } from "../../../features/radio/stations.js";
import { CountListeners, FormatClock, GetSession, StartRadio } from "../../../features/radio/player.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { IsStaff } from "../../../utils/permissions.js";

const MAX_CHOICES = 25;
const MAX_CHOICE_NAME = 100;
// P1, P2 and P3 first when nothing is typed, then the P4 of your city (from your city role)
const MAIN_SR_CHANNELS = ["sr:132", "sr:163", "sr:164"];
const LOCAL_P4: Record<string, string> = {
	bor: "sr:206", // P4 Sjuhärad
	got: "sr:212", // P4 Göteborg
	hal: "sr:220", // P4 Halland
	hel: "sr:207", // P4 Malmöhus
	jon: "sr:203", // P4 Jönköping
	kun: "sr:220", // P4 Halland
	lin: "sr:222", // P4 Östergötland
	lun: "sr:207", // P4 Malmöhus
	mal: "sr:207", // P4 Malmöhus
	nyk: "sr:202", // P4 Sörmland
	sthn: "sr:701", // P4 Stockholm
	sths: "sr:701", // P4 Stockholm
	tro: "sr:219", // P4 Väst
	vax: "sr:214", // P4 Kronoberg
	ore: "sr:221", // P4 Örebro
};

type Choice = { name: string; value: string };
const ToChoice = (name: string, value: string): Choice => ({ name: name.length > MAX_CHOICE_NAME ? `${name.slice(0, MAX_CHOICE_NAME - 1)}…` : name, value });

/** Every word typed is somewhere in the text, so "p4 göt" finds "P4 Göteborg" */
const Matches = (text: string, typed: string) => typed.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.toLowerCase().includes(word));

// the big stations first when nothing is typed, the rest are found by searching
const POPULAR_STATIONS = ["RIX FM", "Mix Megapol", "NRJ", "Bandit Rock", "Power Hit Radio", "Lugna Favoriter", "Rockklassiker", "Nostalgi"];

/** "Mix Megapol" and "MIX MEGAPOL " are the same station, radio-browser often has the networks' stations too */
const SameName = (name: string) => name.toLowerCase().replace(/[^a-z0-9åäöæøü]+/g, "");

/**
 * The choices of /radio play: your favourites, SR's channels, the networks' stations, the saved ones, and radio-browser.info for the rest
 * Everything except radio-browser is searched here without a request, so the list comes fast
 */
export async function StationChoices(interaction: AutocompleteInteraction, typed: string): Promise<Choice[]> {
	const favorites = interaction.guildId ? (await GetListener(interaction.guildId, interaction.user.id)).favorites : [];
	const srChannels = await GetSrChannels();
	const networkStations = await GetNetworkStations();
	const member = interaction.guild?.members.cache.get(interaction.user.id);
	const city = member ? GetMemberCity(member) : null;
	const suggested = [...MAIN_SR_CHANNELS, ...(city && LOCAL_P4[city] ? [LOCAL_P4[city]] : [])];

	const pickedSr = typed
		? srChannels.filter((channel) => Matches(channel.name, typed))
		: suggested.map((id) => srChannels.find((channel) => channel.id === id)).filter((channel) => !!channel);
	const pickedNetwork = typed
		? networkStations.filter((station) => Matches(`${station.name} ${station.country}`, typed))
		: POPULAR_STATIONS.map((name) => networkStations.find((station) => station.country === "SE" && SameName(station.name) === SameName(name))).filter((station) => !!station);
	// radio-browser only fills up the list, and not with stations that are already in it
	const knownNames = new Set([...srChannels, ...pickedNetwork].map((station) => SameName(station.name)));
	const pickedWeb = MAX_CHOICES > pickedSr.length + pickedNetwork.length ? (await SearchWebStations(typed)).filter((station) => !knownNames.has(SameName(station.name))) : [];

	const choices: Choice[] = [
		...favorites.filter((favorite) => !typed || Matches(favorite.name, typed)).map((favorite) => ToChoice(`⭐ ${favorite.name}`, favorite.id)),
		...pickedSr.map((channel) => ToChoice(`📻 ${channel.name} · Sveriges Radio`, channel.id)),
		...[...pickedNetwork, ...pickedWeb].map((station) => ToChoice(`🌐 ${station.name} (${station.country})`, station.id)),
	];

	// a favourite is also in the other lists, it is only shown once (as the favourite)
	const seen = new Set<string>();
	return choices.filter((choice) => !seen.has(choice.value) && seen.add(choice.value)).slice(0, MAX_CHOICES);
}

/** The choices of /radio dokumentär: the ones you are in the middle of first, then the newest */
export async function EpisodeChoices(interaction: AutocompleteInteraction, typed: string): Promise<Choice[]> {
	const listener = interaction.guildId ? await GetListener(interaction.guildId, interaction.user.id) : null;
	const episodes = (await GetEpisodes()).filter((episode) => Matches(`${episode.name} ${episode.program}`, typed));

	const started = typed ? [] : episodes.filter((episode) => listener?.progress[episode.id] !== undefined);
	const rest = episodes.filter((episode) => !started.includes(episode));

	return [...started, ...rest].slice(0, MAX_CHOICES).map((episode) => {
		const saved = listener?.progress[episode.id];
		const status = saved !== undefined ? `💾 ${FormatClock(saved)} · ` : listener?.finished.includes(episode.id) ? "✅ " : "";
		const minutes = Math.round(episode.durationSeconds / 60);
		return ToChoice(`${status}${episode.program.split(" ")[0]} · ${episode.name} (${minutes} min)`, episode.id);
	});
}

/**
 * Checks that the radio can play where the member is, and starts it
 * The radio is in one channel per server, it can only be taken from another channel when nobody listens there (or by the staff)
 */
export async function PlayForMember(interaction: ChatInputCommandInteraction, source: RadioSource, startAt = 0): Promise<void> {
	const member = interaction.member as GuildMember;
	const channel = member.voice.channel;
	if (!channel) {
		await interaction.editReply(Fail("Join a voice channel first."));
		return;
	}

	const permissions = channel.permissionsFor(channel.guild.members.me ?? channel.client.user);
	if (!channel.joinable || !permissions?.has(PermissionFlagsBits.Speak)) {
		await interaction.editReply(Fail(`I can't join or speak in <#${channel.id}>.`));
		return;
	}

	const session = GetSession(channel.guild.id);
	if (session && session.channelId !== channel.id) {
		const otherChannel = channel.guild.channels.cache.get(session.channelId);
		const busy = otherChannel?.isVoiceBased() && CountListeners(otherChannel) > 0;
		if (busy && !(await IsStaff(member))) {
			await interaction.editReply(Fail(`The radio is already playing in <#${session.channelId}>.`));
			return;
		}
	}

	const problem = await StartRadio(channel, member, source, startAt);
	if (problem) {
		await interaction.editReply(Fail(problem));
		return;
	}

	const from = startAt > 0 ? ` from **${FormatClock(startAt)}**` : "";
	const noPanel = GetSession(channel.guild.id)?.panel ? "" : "\n-# I can't write in the chat of the voice channel, so there are no buttons.";
	await interaction.editReply({ ...Ok(`Playing **${source.name}**${from} in <#${channel.id}>.${noPanel}`, "📻 Radio"), allowedMentions: { parse: [] } });
}
