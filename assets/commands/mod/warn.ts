import type {
	ChatInputCommandInteraction,
	GuildMember,
	SlashCommandSubcommandBuilder,
} from "discord.js";
import {
	MessageFlags,
	PermissionFlagsBits,
} from "discord.js";
import { COLORS, Fail, Ok, Warn } from "../../../utils/embeds.js";
import { SendLog } from "../../../utils/logChannel.js";
import { AddModAction } from "../../../utils/moderationManager.js";
import { HasPermission } from "../../../utils/permissions.js";
import { ModDm, SendModDm } from "../moderation/shared.js";
import { DeferForAnnounce, IsDenied } from "./shared.js";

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
		)

export default async function command(
	interaction: ChatInputCommandInteraction
) {
	if (!interaction.guild) {
		await interaction.reply({
			...Fail("This command only works in a server."),
			flags: MessageFlags.Ephemeral,
		});
		return;
	}
	await DeferForAnnounce(interaction);

	// warns are for the same people that can mute
	if (!(await HasPermission(interaction, PermissionFlagsBits.ModerateMembers))) return;

	const targetUser = interaction.options.getUser("user", true);
	const targetMember = interaction.options.getMember("user") as GuildMember | null;
	const reason = interaction.options.getString("reason", true);

	if (await IsDenied(interaction, targetMember)) return;

	try {
		const dmSent = await SendModDm(
			targetUser,
			ModDm(COLORS.warning, `⚠️ Warned in ${interaction.guild.name}`, [
				{ name: "Reason", value: reason },
			], "Please follow the rules to avoid further action. Questions? Reply here and the staff will see it."),
			"warning",
		);

		// save it in the moderation history
		const caseNumber = await AddModAction(targetUser.id, interaction.guild.id, {
			type: "warn",
			by: interaction.user.id,
			reason,
			...(dmSent ? {} : { dm: false }),
		});

		await interaction.editReply(
			(caseNumber === null ? Warn : Ok)(
				`**${targetUser.tag}** was warned. (case #${caseNumber ?? "?"})` +
					(caseNumber === null ? "\nCouldn't save it, so it's not in their history." : ""),
			),
		);

		await SendLog(interaction.client, interaction.guild.id, `${interaction.user.tag} has warned <@${targetUser.id}> for the reason: ${reason} (case #${caseNumber ?? "?"})`);
	} catch (err) {
		console.error(err);
		await interaction.editReply(
			Fail(`Couldn't warn them, check my permissions.\n\`${err instanceof Error ? err.message : String(err)}\``),
		);
	}
};
