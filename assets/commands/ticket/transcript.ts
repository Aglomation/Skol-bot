import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags } from "discord.js";
import { BuildTranscriptFile } from "../../../features/tickets.js";
import { Fail, Ok, Warn } from "../../../utils/embeds.js";
import { ExplainError } from "../../../utils/errorText.js";
import { GetTicket } from "./shared.js";

// reading a whole ticket takes up to 10 requests to discord, so a ticket can only be asked for once a minute
const COOLDOWN_MS = 60 * 1000;
const lastRequest = new Map<string, number>();

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("transcript")
		.setDescription("Get the messages of this ticket as a text file, only you can see it");

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const ticket = await GetTicket(interaction, false, true);
	if (!ticket) return;

	const wait = (lastRequest.get(ticket.id) ?? 0) + COOLDOWN_MS - Date.now();
	if (wait > 0) {
		await interaction.editReply(Warn(`Someone just asked for this, try again <t:${Math.ceil((Date.now() + wait) / 1000)}:R>.`));
		return;
	}
	// old entries go, a deleted ticket would stay in here forever
	for (const [id, time] of lastRequest) {
		if (Date.now() - time >= COOLDOWN_MS) lastRequest.delete(id);
	}
	lastRequest.set(ticket.id, Date.now());

	try {
		const file = await BuildTranscriptFile(ticket, interaction.user, "Requested by");
		await interaction.editReply({ ...Ok("📄 Transcript of this ticket"), files: [file] });
	} catch (error) {
		await interaction.editReply(Fail(`Couldn't make the transcript: ${ExplainError(error)}`));
	}
}
