import type { SlashCommandSubcommandBuilder } from "discord.js";
import { FormatClock, RefreshPanel } from "../../../features/radio/panel.js";
import { SeekTo, StopRadio } from "../../../features/radio/player.js";
import { ParseDuration } from "../../../utils/duration.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { StartRadioCommand } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("seek")
		.setDescription("Jump to a time in the documentary")
		.addStringOption((option) => option.setName("time").setDescription("Like 12:30, 1:05:00, 45m or just 45 (minutes)").setMaxLength(12).setRequired(true));

function ParseSeconds(text: string): number | null {
	const trimmed = text.trim();
	if (/^\d+(:\d{1,2}){1,2}$/.test(trimmed)) {
		return trimmed.split(":").reduce((total, part) => total * 60 + Number(part), 0);
	}
	if (/^\d+$/.test(trimmed)) return Number(trimmed) * 60;

	const ms = ParseDuration(trimmed);
	return ms && Number.isFinite(ms) ? ms / 1000 : null;
}

export default async function command(interaction: GuildCommandInteraction) {
	const session = await StartRadioCommand(interaction);
	if (!session) return;
	if (session.source.kind !== "episode") {
		await interaction.editReply(Fail("No documentary is playing, a live station can't jump."));
		return;
	}

	const seconds = ParseSeconds(interaction.options.getString("time", true));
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
	const tooFar = target < seconds ? `\n-# It's only ${FormatClock(session.source.durationSeconds)} long, so it went to the end.` : "";
	await interaction.editReply(Ok(`Jumped to **${FormatClock(target)}**.${tooFar}`));
}
