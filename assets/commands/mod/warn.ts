import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { COLORS, Fail, Ok, Warn } from "../../../utils/embeds.js";
import { SendLog } from "../../../utils/logChannel.js";
import { CheckHierarchy } from "../../../utils/permissions.js";
import { CaseLabel, ModDm, RecordCase, SendDirectMessage, StartModRequest } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("warn")
		.setDescription("Warns a user in the server")
		.addUserOption((option) =>
			option
				.setName("user")
				.setDescription("User to warn")
				.setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("reason")
				.setDescription("Reason for the warning")
				.setMaxLength(400)
				.setRequired(true),
		)
		.addBooleanOption((option) =>
			option
				.setName("announce")
				.setDescription("Whether to send the warning publicly or not")
				.setRequired(false)
		);

export default async function command(interaction: ChatInputCommandInteraction) {
	const request = await StartModRequest(interaction, PermissionFlagsBits.ModerateMembers);
	if (!request) return;

	const { member, user, guild, reason } = request;
	const hierarchyError = member ? CheckHierarchy(request.moderator, member) : null;
	if (hierarchyError) {
		await interaction.editReply(Fail(hierarchyError));
		return;
	}

	try {
		const dmSent = await SendDirectMessage(
			user,
			ModDm(COLORS.warning, `⚠️ Warned in ${guild.name}`, [
				{ name: "Reason", value: reason },
			], "Please follow the rules to avoid further action. Questions? Reply here and the staff will see it."),
		);
		const caseNumber = await RecordCase(request, "warn", { dmSent });

		await interaction.editReply(
			(caseNumber === null ? Warn : Ok)(
				`**${user.tag}** was warned. (${CaseLabel(caseNumber)})` +
					(caseNumber === null ? "\nCouldn't save it, so it's not in their history." : ""),
			),
		);
		await SendLog(interaction.client, guild.id, `${interaction.user.tag} has warned <@${user.id}> for the reason: ${reason} (${CaseLabel(caseNumber)})`);
	} catch (error) {
		console.error(error);
		await interaction.editReply(
			Fail(`Couldn't warn them, check my permissions.\n\`${error instanceof Error ? error.message : String(error)}\``),
		);
	}
}
