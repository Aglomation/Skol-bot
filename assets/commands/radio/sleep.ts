import type { SlashCommandSubcommandBuilder } from "discord.js";
import { SetSleepTimer } from "../../../features/radio/player.js";
import { MINUTE_MS } from "../../../utils/duration.js";
import { Ok } from "../../../utils/embeds.js";
import { DiscordTime } from "../../../utils/format.js";
import { StartRadioCommand } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("sleep")
		.setDescription("Stop the radio by itself after a while")
		.addIntegerOption((option) =>
			option
				.setName("after")
				.setDescription("When it stops")
				.setRequired(true)
				.addChoices(
					{ name: "15 minutes", value: 15 },
					{ name: "30 minutes", value: 30 },
					{ name: "45 minutes", value: 45 },
					{ name: "1 hour", value: 60 },
					{ name: "1.5 hours", value: 90 },
					{ name: "2 hours", value: 120 },
					{ name: "Turn it off", value: 0 },
				),
		);

export default async function command(interaction: GuildCommandInteraction) {
	const session = await StartRadioCommand(interaction);
	if (!session) return;

	const minutes = interaction.options.getInteger("after", true);
	if (minutes === 0) {
		const hadOne = session.sleepAt !== null;
		SetSleepTimer(session, null);
		await interaction.editReply(Ok(hadOne ? "Sleep timer off." : "There was no sleep timer."));
		return;
	}

	SetSleepTimer(session, minutes * MINUTE_MS);
	await interaction.editReply(Ok(`The radio stops ${DiscordTime(session.sleepAt ?? Date.now(), "R")}.\n-# Pick **Turn it off** to cancel.`));
}
