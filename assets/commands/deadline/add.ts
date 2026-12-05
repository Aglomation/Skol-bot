import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { AddDeadline } from "../../../features/deadlines.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { DiscordTime } from "../../../utils/format.js";
import { ParseSwedenTime } from "../../../utils/swedenTime.js";

// a date without a time is due at the end of that day
const DEFAULT_TIME = { hour: 23, minute: 59 };
const MAX_AHEAD_MS = 365 * 24 * 60 * 60 * 1000;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("add")
		.setDescription("Add a deadline")
		.addStringOption((option) => option.setName("what").setDescription("Like Svenska essä or Matte prov kap 3").setMaxLength(200).setRequired(true))
		.addStringOption((option) => option.setName("when").setDescription("Like fredag, 24/12, 2026-12-24 or 15/1 08:30 (Swedish time). Default time 23:59").setMaxLength(40).setRequired(true));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const now = Date.now();
	const dueAt = ParseSwedenTime(interaction.options.getString("when", true), DEFAULT_TIME, now);
	if (dueAt === null) {
		await interaction.editReply(Fail("I couldn't read that date. Write it like `fredag`, `24/12`, `2026-12-24` or `15/1 08:30`."));
		return;
	}
	if (dueAt <= now) {
		await interaction.editReply(Fail(`${DiscordTime(dueAt)} has already passed, pick a later date.`));
		return;
	}
	if (dueAt - now > MAX_AHEAD_MS) {
		await interaction.editReply(Fail("That's more than a year away, pick an earlier date."));
		return;
	}

	const deadline = await AddDeadline({ userId: interaction.user.id, guildId: interaction.guild.id, text: interaction.options.getString("what", true), dueAt });
	if (typeof deadline === "string") {
		await interaction.editReply(Fail(deadline));
		return;
	}

	const dm = deadline.remindAt ? `\n-# I'll DM you ${DiscordTime(deadline.remindAt, "R")} as a heads-up.` : "";
	await interaction.editReply({
		...Ok(`**${deadline.text}** is due ${DiscordTime(dueAt, "f")} (${DiscordTime(dueAt, "R")}).${dm}`, "📌 Deadline added"),
		allowedMentions: { parse: [] },
	});
}
