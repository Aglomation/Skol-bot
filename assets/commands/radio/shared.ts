import type { AutocompleteInteraction } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { GetMemberCity } from "../../../features/breaks.js";
import type { RadioSource } from "../../../features/radio/catalog.js";
import { GetEpisodes, GetSrChannels, SearchWebStations } from "../../../features/radio/catalog.js";
import { GetListener } from "../../../features/radio/listeners.js";
import { FormatClock } from "../../../features/radio/panel.js";
import { CheckControl, CountListeners, GetSession, StartRadio } from "../../../features/radio/player.js";
import type { Session } from "../../../features/radio/session.js";
import { GetNetworkStations } from "../../../features/radio/stations.js";
import type { Choice } from "../../../utils/choices.js";
import { MAX_CHOICES, ToChoice } from "../../../utils/choices.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { IsStaff } from "../../../utils/permissions.js";

const MAIN_SR_CHANNELS = ["sr:132", "sr:163", "sr:164"]; // P1, P2, P3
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

const Matches = (text: string, typed: string) => typed.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.toLowerCase().includes(word));

const POPULAR_STATIONS = ["RIX FM", "Mix Megapol", "NRJ", "Bandit Rock", "Power Hit Radio", "Lugna Favoriter", "Rockklassiker", "Nostalgi"];

const ComparableName = (name: string) => name.toLowerCase().replace(/[^a-z0-9åäöæøü]+/g, "");

export async function StationChoices(typed: string, { guild, member }: AutocompleteInteraction<"cached">): Promise<Choice[]> {
	const { favorites } = await GetListener(guild.id, member.id);
	const srChannels = await GetSrChannels();
	const networkStations = await GetNetworkStations();
	const city = GetMemberCity(member);
	const suggested = [...MAIN_SR_CHANNELS, ...(city && LOCAL_P4[city] ? [LOCAL_P4[city]] : [])];

	const pickedSr = typed
		? srChannels.filter((channel) => Matches(channel.name, typed))
		: suggested.map((id) => srChannels.find((channel) => channel.id === id)).filter((channel) => !!channel);
	const pickedNetwork = typed
		? networkStations.filter((station) => Matches(`${station.name} ${station.country}`, typed))
		: POPULAR_STATIONS.map((name) => networkStations.find((station) => station.country === "SE" && ComparableName(station.name) === ComparableName(name))).filter((station) => !!station);
	const knownNames = new Set([...srChannels, ...pickedNetwork].map((station) => ComparableName(station.name)));
	const hasRoom = pickedSr.length + pickedNetwork.length < MAX_CHOICES;
	const pickedWeb = hasRoom ? (await SearchWebStations(typed)).filter((station) => !knownNames.has(ComparableName(station.name))) : [];

	const choices: Choice[] = [
		...favorites.filter((favorite) => !typed || Matches(favorite.name, typed)).map((favorite) => ToChoice(`⭐ ${favorite.name}`, favorite.id)),
		...pickedSr.map((channel) => ToChoice(`📻 ${channel.name} · Sveriges Radio`, channel.id)),
		...[...pickedNetwork, ...pickedWeb].map((station) => ToChoice(`🌐 ${station.name} (${station.country})`, station.id)),
	];

	const seen = new Set<string>();
	return choices.filter((choice) => !seen.has(choice.value) && seen.add(choice.value)).slice(0, MAX_CHOICES);
}

export async function EpisodeChoices(typed: string, { guild, member }: AutocompleteInteraction<"cached">): Promise<Choice[]> {
	const { progress, finished } = await GetListener(guild.id, member.id);
	const episodes = (await GetEpisodes()).filter((episode) => Matches(`${episode.name} ${episode.program}`, typed));

	const started = typed ? [] : episodes.filter((episode) => progress[episode.id] !== undefined);
	const rest = episodes.filter((episode) => !started.includes(episode));

	return [...started, ...rest].slice(0, MAX_CHOICES).map((episode) => {
		const saved = progress[episode.id];
		const status = saved !== undefined ? `💾 ${FormatClock(saved)} · ` : finished.includes(episode.id) ? "✅ " : "";
		const minutes = Math.round(episode.durationSeconds / 60);
		return ToChoice(`${status}${episode.program.split(" ")[0]} · ${episode.name} (${minutes} min)`, episode.id);
	});
}

export async function StartRadioCommand(interaction: GuildCommandInteraction): Promise<Session | null> {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const session = GetSession(interaction.guild.id);
	if (!session) {
		await interaction.editReply(Fail("The radio isn't playing."));
		return null;
	}
	return (await CheckControl(interaction, session)) ? session : null;
}

export async function PlayForMember(interaction: GuildCommandInteraction, source: RadioSource, startAt = 0): Promise<void> {
	const member = interaction.member;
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
	await interaction.editReply(Ok(`Playing **${source.name}**${from} in <#${channel.id}>.${noPanel}`, "Radio"));
}
