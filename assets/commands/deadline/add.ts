import type { SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { AddDeadline } from "../../../features/deadlines.js";
import { ParseDueAt } from "../../../features/personalList.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { DiscordTime, TimeAndLeft } from "../../../utils/format.js";

const DEFAULT_TIME = { hour: 23, minute: 59 };

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("add")
		.setDescription("Add a deadline")
		.addStringOption((option) => option.setName("what").setDescription("Like Svenska essä or Matte prov kap 3").setMaxLength(200).setRequired(true))
		.addStringOption((option) => option.setName("when").setDescription("Like fredag, 24/12, 2026-12-24 or 15/1 08:30 (Swedish time). Default time 23:59").setMaxLength(40).setRequired(true));

export default async function command(interaction: GuildCommandInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const dueAt = ParseDueAt(interaction.options.getString("when", true), DEFAULT_TIME, "`fredag`, `24/12`, `2026-12-24` or `15/1 08:30`");
	if (typeof dueAt === "string") {
		await interaction.editReply(Fail(dueAt));
		return;
	}

	const deadline = await AddDeadline({ userId: interaction.user.id, guildId: interaction.guild.id, text: interaction.options.getString("what", true), dueAt });
	if (typeof deadline === "string") {
		await interaction.editReply(Fail(deadline));
		return;
	}

	const dm = deadline.remindAt ? `\n-# I'll DM you ${DiscordTime(deadline.remindAt, "R")} as a heads-up.` : "";
	await interaction.editReply(Ok(`**${deadline.text}** is due ${TimeAndLeft(dueAt)}.${dm}`, "Deadline added"));
}
