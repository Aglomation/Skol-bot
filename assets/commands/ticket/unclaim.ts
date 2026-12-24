import type { SlashCommandSubcommandBuilder } from "discord.js";
import { ClaimCommand } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("unclaim")
		.setDescription("Let someone else take this ticket (staff)");

export default ClaimCommand(false, "You let go of this ticket.");
