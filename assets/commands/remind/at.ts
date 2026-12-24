import type { SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { ParseDueAt } from "../../../features/personalList.js";
import { Fail } from "../../../utils/embeds.js";
import { TimeAndLeft } from "../../../utils/format.js";
import { AboutOption, SetReminder } from "./shared.js";

const DEFAULT_TIME = { hour: 8, minute: 0 };
const EXAMPLES = "`14:30`, `imorgon 8:00`, `fredag 15:00`, `24/12 18:00` or `2026-12-24 18:00` (Swedish time)";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("at")
		.setDescription("Set a reminder for a date and time")
		.addStringOption((option) => option.setName("when").setDescription("Like 14:30, imorgon 8:00, fredag 15:00 or 24/12 18:00 (Swedish time)").setMaxLength(40).setRequired(true))
		.addStringOption(AboutOption);

export default async function command(interaction: GuildCommandInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const dueAt = ParseDueAt(interaction.options.getString("when", true), DEFAULT_TIME, EXAMPLES);
	if (typeof dueAt === "string") {
		await interaction.editReply(Fail(dueAt));
		return;
	}

	await SetReminder(interaction, dueAt, TimeAndLeft(dueAt, "F"));
}
