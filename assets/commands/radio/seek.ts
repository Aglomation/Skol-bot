import type { ChatInputCommandInteraction, GuildMember, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { CanControl, FormatClock, GetSession, RefreshPanel, SeekTo, StopRadio } from "../../../features/radio/player.js";
import { ParseDuration } from "../../../utils/duration.js";
import { Fail, Ok } from "../../../utils/embeds.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("seek")
		.setDescription("Jump to a time in the documentary")
		.addStringOption((option) => option.setName("time").setDescription("Like 12:30, 1:05:00, 45m or just 45 (minutes)").setMaxLength(12).setRequired(true));

/** "12:30" and "1:05:00" are clock times, "45m" a duration, a plain number is minutes. In seconds, null if it can't be read */
function ParseTime(text: string): number | null {
	const trimmed = text.trim();
	if (/^\d+(:\d{1,2}){1,2}$/.test(trimmed)) {
		return trimmed.split(":").reduce((total, part) => total * 60 + Number(part), 0);
	}
	if (/^\d+$/.test(trimmed)) return Number(trimmed) * 60;

	const ms = ParseDuration(trimmed);
	return ms === null || !Number.isFinite(ms) ? null : ms / 1000;
}

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const session = GetSession(interaction.guild.id);
	if (!session || session.source.kind !== "episode") {
		await interaction.editReply(Fail("No documentary is playing, a live station can't jump."));
		return;
	}
	if (!(await CanControl(session, interaction.member as GuildMember))) {
		await interaction.editReply(Fail(`Join <#${session.channelId}> to control the radio.`));
		return;
	}

	const seconds = ParseTime(interaction.options.getString("time", true));
	if (seconds === null) {
		await interaction.editReply(Fail("Write the time like `12:30`, `45m` or `45`."));
		return;
	}

	let target: number;
	try {
		target = await SeekTo(session, seconds);
	} catch (error) {
		console.error("Radio seek:", error);
		await StopRadio(interaction.guild.id);
		await interaction.editReply(Fail("The documentary didn't load from there, so the radio stopped. Start it again with `/radio dokumentär`."));
		return;
	}
	RefreshPanel(session);
	const length = session.source.kind === "episode" ? session.source.durationSeconds : 0;
	await interaction.editReply(
		Ok(`⏩ Jumped to **${FormatClock(target)}**.${target < seconds ? `\n-# It's only ${FormatClock(length)} long, so it went to the end.` : ""}`),
	);
}
