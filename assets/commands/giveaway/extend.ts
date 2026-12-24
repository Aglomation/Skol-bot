import type { SlashCommandSubcommandBuilder } from "discord.js";
import { DURATION_HELP, ExtendGiveaway, GIVEAWAY_LENGTH } from "../../../features/giveaway.js";
import { FormatDuration, ParseDuration } from "../../../utils/duration.js";
import { Fail, Ok } from "../../../utils/embeds.js";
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

	await ExtendGiveaway(interaction.client, giveaway, durationMs);
	await interaction.editReply(Ok(`Extended by **${FormatDuration(durationMs)}**\n-# Now ends ${DiscordTime(giveaway.endsAt, "R")}.`));
	await LogAction(interaction, `extended the giveaway for **${giveaway.prize}** by ${FormatDuration(durationMs)}.`, SendRoutineLog);
}
