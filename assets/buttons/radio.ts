import { EmbedBuilder, escapeMarkdown, MessageFlags } from "discord.js";
import { ToggleFavorite } from "../../features/radio/listeners.js";
import { BuildPanel, MarkPanelShown, RADIO_BUTTON_ID, RADIO_COLOR, SKIP_SECONDS, SpotifySearch } from "../../features/radio/panel.js";
import {
	ChangeVolume,
	CheckControl,
	GetSession,
	NextSleepMinutes,
	SeekTo,
	SetSleepTimer,
	StartRadio,
	StopRadio,
	TogglePause
} from "../../features/radio/player.js";
import type { Session } from "../../features/radio/session.js";
import { Position } from "../../features/radio/session.js";
import { MINUTE_MS } from "../../utils/duration.js";
import { Fail, Info, Ok } from "../../utils/embeds.js";
import { Cut, DiscordTime } from "../../utils/format.js";
import { Respond } from "../../utils/respond.js";

function StepSleepTimer(session: Session): void {
	const minutes = NextSleepMinutes(session.sleepAt && session.sleepAt - Date.now());
	SetSleepTimer(session, minutes && minutes * MINUTE_MS);
}

const CHANGES: Record<string, (session: Session) => unknown> = {
	pause: TogglePause,
	volumeup: (session) => ChangeVolume(session, true),
	volumedown: (session) => ChangeVolume(session, false),
	forward: (session) => SeekTo(session, Position(session) + SKIP_SECONDS),
	back: (session) => SeekTo(session, Position(session) - SKIP_SECONDS),
	sleep: StepSleepTimer,
};

async function ChangeRadio(interaction: GuildButtonInteraction, session: Session, action: string): Promise<void> {
	await interaction.deferUpdate();
	if (action === "stop") {
		await StopRadio(session.guildId);
		return;
	}

	try {
		await CHANGES[action]?.(session);
	} catch (error) {
		console.error("Radio button:", error);
		await StopRadio(session.guildId);
		await interaction.followUp({ ...Fail("The station didn't answer, so the radio stopped. Start it again with `/radio play`."), flags: MessageFlags.Ephemeral });
		return;
	}

	MarkPanelShown(session);
	await interaction.editReply(BuildPanel(session)).catch(() => null);
}

async function ShowRecentSongs(interaction: GuildButtonInteraction, session: Session): Promise<void> {
	if (session.songs.length === 0) {
		await Respond(interaction, Info("No songs yet, this station hasn't said what it plays."));
		return;
	}

	const manyStations = new Set(session.songs.map((song) => song.station)).size > 1;
	const lines = session.songs.map((song) => {
		const title = escapeMarkdown(Cut(song.title, 80)).replace(/[[\]]/g, "");
		return `${DiscordTime(song.at, "t")} [${title}](${SpotifySearch(song.title)})${manyStations ? ` · ${escapeMarkdown(Cut(song.station, 30))}` : ""}`;
	});
	const embed = new EmbedBuilder().setColor(RADIO_COLOR).setTitle("Recent songs").setDescription(lines.join("\n")).setFooter({ text: "The links search Spotify" });
	await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

async function PlayPreviousStation(interaction: GuildButtonInteraction, session: Session): Promise<void> {
	const previous = session.previous;
	const channel = interaction.guild.channels.cache.get(session.channelId);
	if (!previous || !channel?.isVoiceBased()) {
		await Respond(interaction, Fail("There's no station to go back to."));
		return;
	}

	await interaction.deferUpdate();
	const problem = await StartRadio(channel, interaction.member, previous);
	if (problem) await interaction.followUp({ ...Fail(problem), flags: MessageFlags.Ephemeral });
}

async function ToggleFavoriteStation(interaction: GuildButtonInteraction, session: Session): Promise<void> {
	const source = session.source;
	const added = await ToggleFavorite(session.guildId, interaction.user.id, { id: source.id, name: source.name });
	await Respond(interaction, Ok(added ? `Added **${source.name}** to your favourites.\n-# Favourites come first in \`/radio play\`.` : `Removed **${source.name}** from your favourites.`));
}

const button: Button = {
	data: { customId: RADIO_BUTTON_ID },

	async execute(interaction: GuildButtonInteraction) {
		const action = interaction.customId.split(":")[1];
		const session = GetSession(interaction.guild.id);

		if (!session || session.panel?.id !== interaction.message.id) {
			await Respond(interaction, Fail("This radio isn't playing anymore, start it with `/radio play`."));
			await interaction.message.delete().catch(() => null);
			return;
		}

		if (action === "favorite") await ToggleFavoriteStation(interaction, session);
		else if (action === "songs") await ShowRecentSongs(interaction, session);
		else if (!(await CheckControl(interaction, session))) return;
		else if (action === "previous") await PlayPreviousStation(interaction, session);
		else await ChangeRadio(interaction, session, action);
	},
};

export default button;
