import type { SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { MAX_AHEAD_MS } from "../../../features/personalList.js";
import { FormatDuration, MINUTE_MS, ParseDuration } from "../../../utils/duration.js";
import { Fail } from "../../../utils/embeds.js";
import { DiscordTime } from "../../../utils/format.js";
import { AboutOption, SetReminder } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("me")
		.setDescription("Set a reminder")
		.addStringOption((option) => option.setName("in").setDescription("When, like 30m, 2h or 1d 12h").setMaxLength(30).setRequired(true))
		.addStringOption(AboutOption);

export default async function command(interaction: GuildCommandInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const delayMs = ParseDuration(interaction.options.getString("in", true), { min: MINUTE_MS, max: MAX_AHEAD_MS });
	if (delayMs === null) {
		await interaction.editReply(Fail("Pick a time between 1 minute and 1 year, like `30m`, `2h` or `1d 12h`."));
		return;
	}

	const dueAt = Date.now() + delayMs;
	await SetReminder(interaction, dueAt, `in **${FormatDuration(delayMs)}** (${DiscordTime(dueAt)})`);
}
