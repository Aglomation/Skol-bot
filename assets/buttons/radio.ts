import type { ButtonInteraction, GuildMember } from "discord.js";
import { MessageFlags } from "discord.js";
import { ToggleFavorite } from "../../features/radio/listeners.js";
import {
	CanControl,
	ChangeVolume,
	GetSession,
	MarkPanelShown,
	BuildPanel,
	Position,
	RADIO_BUTTON_ID,
	SeekTo,
	SKIP_SECONDS,
	StopRadio,
	TogglePause,
} from "../../features/radio/player.js";
import { Fail, Ok } from "../../utils/embeds.js";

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

/** ⭐ is only for the one who pressed it, it changes nobody else's radio */
async function Favorite(interaction: ButtonInteraction, session: Session): Promise<void> {
	const source = session.source;
	const added = await ToggleFavorite(session.guildId, interaction.user.id, { id: source.id, name: source.name });
	await interaction.reply({
		...Ok(added ? `⭐ **${source.name}** is one of your favourites, it comes first in \`/radio play\`.` : `Removed **${source.name}** from your favourites.`),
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

		if (!(await CanControl(session, interaction.member as GuildMember))) {
			await interaction.reply({ ...Fail(`Join <#${session.channelId}> to control the radio.`), flags: MessageFlags.Ephemeral });
			return;
		}

		await ChangeRadio(interaction, session, action);
	},
};

export default button;
