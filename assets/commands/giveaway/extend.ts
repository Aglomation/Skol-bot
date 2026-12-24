import type { SlashCommandSubcommandBuilder } from "discord.js";
import { DURATION_HELP, ExtendGiveaway, GIVEAWAY_LENGTH } from "../../../features/giveaway.js";
import { FormatDuration, ParseDuration } from "../../../utils/duration.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { DiscordTime } from "../../../utils/format.js";
import { LogAction, SendRoutineLog } from "../../../utils/logChannel.js";
import { GiveawayOption, StartGiveawayCommand } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("extend")
		.setDescription("Make a giveaway run longer")
		.addStringOption(GiveawayOption("The giveaway to extend"))
		.addStringOption((option) =>
			option.setName("duration").setDescription("How much longer, like 30m, 2h or 1d").setRequired(true),
		);

export default async function command(interaction: GuildCommandInteraction) {
	const giveaway = await StartGiveawayCommand(interaction, "extend", "running");
	if (!giveaway) return;

	const durationMs = ParseDuration(interaction.options.getString("duration", true), GIVEAWAY_LENGTH);
	if (durationMs === null) {
		await interaction.editReply(Fail(DURATION_HELP));
		return;
	}
	if (giveaway.endsAt + durationMs - Date.now() > GIVEAWAY_LENGTH.max) {
		await interaction.editReply(Fail("A giveaway can run for 60 days at most."));
		return;
	}

	const edited = await ExtendGiveaway(interaction.client, giveaway, durationMs);
	const extended = `Extended by **${FormatDuration(durationMs)}**\n-# Now ends ${DiscordTime(giveaway.endsAt, "R")}.`;
	await interaction.editReply(edited ? Ok(extended) : Warn(`${extended}\n-# I couldn't update the giveaway message.`));
	await LogAction(interaction, `extended the giveaway for **${giveaway.prize}** by ${FormatDuration(durationMs)}.`, SendRoutineLog);
}
