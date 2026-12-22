import type { ButtonInteraction, GuildMember } from "discord.js";
import { EmbedBuilder, escapeMarkdown, MessageFlags } from "discord.js";
import { ToggleFavorite } from "../../features/radio/listeners.js";
import {
	BuildPanel,
	CanControl,
	ChangeVolume,
	GetSession,
	MarkPanelShown,
	NextSleepMinutes,
	Position,
	RADIO_BUTTON_ID,
	RADIO_COLOR,
	SeekTo,
	SetSleepTimer,
	SKIP_SECONDS,
	SpotifySearch,
	StartRadio,
	StopRadio,
	TogglePause,
} from "../../features/radio/player.js";
import { Fail, Info, Ok } from "../../utils/embeds.js";
import { Cut, DiscordTime } from "../../utils/format.js";

type Session = NonNullable<ReturnType<typeof GetSession>>;

/** The buttons that change the radio for everyone, the panel is redrawn after */
async function ChangeRadio(interaction: ButtonInteraction, session: Session, action: string): Promise<void> {
	if (action === "stop") {
		await interaction.deferUpdate();
		await StopRadio(session.guildId);
		return;
	}

	// pausing and jumping start a new stream, that can take a second
	await interaction.deferUpdate();
	try {
		if (action === "pause") await TogglePause(session);
		else if (action === "volumeup" || action === "volumedown") ChangeVolume(session, action === "volumeup");
		else if (action === "back" || action === "forward") await SeekTo(session, Position(session) + (action === "forward" ? SKIP_SECONDS : -SKIP_SECONDS));
		else if (action === "sleep") {
			const next = NextSleepMinutes(session.sleepAt ? session.sleepAt - Date.now() : null);
			SetSleepTimer(session, next === null ? null : next * 60 * 1000);
		}
	} catch (error) {
		// the new stream didn't start, a radio without sound would just sit there
		console.error("Radio button:", error);
		await StopRadio(session.guildId);
		await interaction.followUp({ ...Fail("The station didn't answer, so the radio stopped. Start it again with `/radio play`."), flags: MessageFlags.Ephemeral });
		return;
	}

	MarkPanelShown(session);
	await interaction.editReply(BuildPanel(session)).catch(() => null);
}

/** 🎶 the last songs, only for the one who pressed it, each one links to a Spotify search */
async function Songs(interaction: ButtonInteraction, session: Session): Promise<void> {
	if (session.songs.length === 0) {
		await interaction.reply({ ...Info("No songs yet, this station hasn't said what it plays."), flags: MessageFlags.Ephemeral });
		return;
	}

	// the station is only worth showing when the list has more than one
	const manyStations = new Set(session.songs.map((song) => song.station)).size > 1;
	const lines = session.songs.map((song) => {
		const title = escapeMarkdown(Cut(song.title, 80)).replace(/[[\]]/g, "");
		return `${DiscordTime(song.at, "t")} [${title}](${SpotifySearch(song.title)})${manyStations ? ` · ${escapeMarkdown(Cut(song.station, 30))}` : ""}`;
	});
	const embed = new EmbedBuilder().setColor(RADIO_COLOR).setTitle("Recent songs").setDescription(lines.join("\n")).setFooter({ text: "The links search Spotify" });
	await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
}

/** ↩️ back to the station from before, pressing it again goes back again */
async function Previous(interaction: ButtonInteraction, session: Session): Promise<void> {
	const previous = session.previous;
	const channel = interaction.guild?.channels.cache.get(session.channelId);
	if (!previous || !channel?.isVoiceBased()) {
		await interaction.reply({ ...Fail("There's no station to go back to."), flags: MessageFlags.Ephemeral });
		return;
	}

	// it posts a new panel, the old one with this button is removed
	await interaction.deferUpdate();
	const problem = await StartRadio(channel, interaction.member as GuildMember, previous);
	if (problem) await interaction.followUp({ ...Fail(problem), flags: MessageFlags.Ephemeral });
}

/** ⭐ is only for the one who pressed it, it changes nobody else's radio */
async function Favorite(interaction: ButtonInteraction, session: Session): Promise<void> {
	const source = session.source;
	const added = await ToggleFavorite(session.guildId, interaction.user.id, { id: source.id, name: source.name });
	await interaction.reply({
		...Ok(added ? `Added **${source.name}** to your favourites.\n-# Favourites come first in \`/radio play\`.` : `Removed **${source.name}** from your favourites.`),
		flags: MessageFlags.Ephemeral,
		allowedMentions: { parse: [] },
	});
}

// the buttons on the panel of the radio (features/radio/player.ts)
const button: Button = {
	data: { customId: RADIO_BUTTON_ID },

	async execute(interaction: ButtonInteraction) {
		if (!interaction.guild) return;
		const action = interaction.customId.split(":")[1];
		const session = GetSession(interaction.guild.id);

		// an old panel, from before the radio stopped or the bot restarted
		if (!session || session.panel?.id !== interaction.message.id) {
			await interaction.reply({ ...Fail("This radio isn't playing anymore, start it with `/radio play`."), flags: MessageFlags.Ephemeral });
			await interaction.message.delete().catch(() => null);
			return;
		}

		if (action === "favorite") {
			await Favorite(interaction, session);
			return;
		}
		if (action === "songs") {
			await Songs(interaction, session);
			return;
		}

		if (!(await CanControl(session, interaction.member as GuildMember))) {
			await interaction.reply({ ...Fail(`Join <#${session.channelId}> to control the radio.`), flags: MessageFlags.Ephemeral });
			return;
		}

		if (action === "previous") {
			await Previous(interaction, session);
			return;
		}
		await ChangeRadio(interaction, session, action);
	},
};

export default button;
