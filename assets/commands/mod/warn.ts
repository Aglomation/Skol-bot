import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { GiveWarning, WARN_RULE } from "../../../features/warnLimit.js";
import { UserOption } from "../../../utils/options.js";
import { AnnounceOption, FinishModRequest, ReasonOption, StartModRequest } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("warn")
		.setDescription("Warn a user")
		.addUserOption(UserOption("User to warn"))
		.addStringOption(ReasonOption(`warning, ${WARN_RULE}`))
		.addBooleanOption(AnnounceOption);

export default async function command(interaction: GuildCommandInteraction) {
	const request = await StartModRequest(interaction, PermissionFlagsBits.ModerateMembers);
	if (!request) return;

	const { caseNumber, autoMute } = await GiveWarning({ ...request, by: interaction.user.id });
	await FinishModRequest(request, caseNumber, { done: "warned", unsaved: "it's not in their history", notes: [autoMute] });
}
