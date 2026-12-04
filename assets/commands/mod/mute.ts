import type {
	ChatInputCommandInteraction,
	GuildMember,
	SlashCommandSubcommandBuilder,
} from "discord.js";
import {
	PermissionFlagsBits,
} from "discord.js";
import { COLORS, Fail, Ok, Warn } from "../../../utils/embeds.js";
import { SendLog } from "../../../utils/logChannel.js";
import { AddModAction, TimeoutLength, UntilFromDuration } from "../../../utils/moderationManager.js";
import { HasPermission } from "../../../utils/permissions.js";
import { PurgeChannels } from "../../../utils/purgeMessages.js";
import { ParseDuration } from "../../../utils/stringConvert.js";
import { ModDm, SendModDm } from "../moderation/shared.js";
import {
	CountDeleted,
	DeferForAnnounce,
	DELETE_MESSAGES_CHOICES,
	EndsText,
	ExpiresAt,
	IsDenied,
	LogEndsText,
	VisibleTextChannels,
} from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("mute")
		.setDescription("Mutes a user (timeout)")
		.addUserOption((option) =>
			option.setName("user").setDescription("User to mute").setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("reason")
				.setDescription("Reason for the mute")
				.setMaxLength(400)
				.setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("duration")
				.setDescription(
					"Duration of the mute (s, m, h, d, w, mo, y, inf) [mutes >28d gets refreshed until <28d]",
				)
				.setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("deletemessages")
				.setDescription("Whether to delete the user's messages")
				.setRequired(false)
				.setChoices(...DELETE_MESSAGES_CHOICES),
		)
		.addBooleanOption((option) =>
			option
				.setName("announce")
				.setDescription("Whether to send the mute command publicly or not")
				.setRequired(false)
		);

export default async function command(
	interaction: ChatInputCommandInteraction
) {
	await DeferForAnnounce(interaction);
	if (!interaction.guild) {
		await interaction.editReply(Fail("This command only works in a server."));
		return;
	}

	// a timeout is the moderate members permission, mute members is the voice mute
	if (!(await HasPermission(interaction, PermissionFlagsBits.ModerateMembers))) return;

	const user = interaction.options.getUser("user", true);
	const member = interaction.options.getMember("user") as GuildMember | null;
	const reason = interaction.options.getString("reason", true);
	const duration = ParseDuration(interaction.options.getString("duration") || "");
	const deleteMessagesDuration = ParseDuration(
		interaction.options.getString("deletemessages", false) || "",
	);

	if (!member) {
		await interaction.editReply(Fail("They aren't in this server."));
		return;
	}

	if (await IsDenied(interaction, member)) return;

	if (!duration) {
		await interaction.editReply(Fail("Invalid duration. Use e.g. `30m`, `1h` or `inf`."));
		return;
	}

	try {
		// If the duration is longer than 28 days it needs to be refreshed later.
		await member.timeout(TimeoutLength(UntilFromDuration(duration)), reason);

		const expiresAt = ExpiresAt(duration);

		const dmSent = await SendModDm(
			user,
			ModDm(COLORS.error, `🔇 Muted in ${interaction.guild.name}`, [
				{ name: "Reason", value: reason },
				{ name: "Ends", value: EndsText(expiresAt) },
			], "You can't chat, react or talk in voice until then. Think it's a mistake? Reply here and the staff will see it."),
		);

		// save it in the moderation history
		const caseNumber = await AddModAction(user.id, interaction.guild.id, {
			type: "mute",
			by: interaction.user.id,
			reason,
			until: UntilFromDuration(duration),
			...(dmSent ? {} : { dm: false }),
		});

		await interaction.editReply(
			(caseNumber === null ? Warn : Ok)(
				`**${user.tag}** was muted. (case #${caseNumber ?? "?"})` +
					(caseNumber === null ? "\nCouldn't save it, so it won't be refreshed or put back if they rejoin." : ""),
			),
		);

		await SendLog(interaction.client, interaction.guild.id, `${interaction.user.tag} has muted <@${user.id}> until: ${LogEndsText(expiresAt)} for the reason: ${reason} (case #${caseNumber ?? "?"})`);

		if (deleteMessagesDuration && deleteMessagesDuration > 0) {
			const results = await PurgeChannels(
				VisibleTextChannels(member),
				user.id,
				deleteMessagesDuration,
			);

			await SendLog(interaction.client, interaction.guild.id, `Deleted ${CountDeleted(results)} messages from <@${user.id}> as part of the mute.`);
		}
	} catch (err) {
		console.error(err);
		await interaction.editReply(Fail("Couldn't mute them, check that my role is high enough."));
	}
};
