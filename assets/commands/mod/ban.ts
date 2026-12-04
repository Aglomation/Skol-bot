import type {
	ChatInputCommandInteraction,
	Guild,
	GuildMember,
	SlashCommandSubcommandBuilder,
	User,
} from "discord.js";
import {
	MessageFlags,
	PermissionFlagsBits,
} from "discord.js";
import { COLORS, Fail, Ok, Warn } from "../../../utils/embeds.js";
import { SendLog } from "../../../utils/logChannel.js";
import { AddModAction, GetActiveBan, SERVER_INVITE, UntilFromDuration } from "../../../utils/moderationManager.js";
import { HasPermission } from "../../../utils/permissions.js";
import { GetProfile } from "../../../utils/profileManager.js";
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

const DM_FOOTER = "Think it's a mistake? Reply here and the staff will see it.";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
		.setName("ban")
		.setDescription("Bans a user from the server (ban)")
		.addUserOption((option) =>
			option
				.setName("user")
				.setDescription("User to ban")
				.setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("reason")
				.setDescription("Reason for the ban")
				.setMaxLength(400)
				.setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("duration")
				.setDescription("Duration of the ban (s, m, h, d, w, mo, y, inf)")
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
				.setDescription("Whether to send the ban command publicly or not")
				.setRequired(false)
		);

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

	if (!(await HasPermission(interaction, PermissionFlagsBits.BanMembers))) return;
	const targetUser = interaction.options.getUser("user", true);
	const targetMember = interaction.options.getMember(
		"user",
	) as GuildMember | null;
	const reason = interaction.options.getString("reason", true);
	const duration = ParseDuration(interaction.options.getString("duration") || "");
	const deleteMessagesDuration = ParseDuration(
		interaction.options.getString("deletemessages", false) || "",
	);

	if (await IsDenied(interaction, targetMember)) return;

	if (!duration) {
		await interaction.editReply(Fail("Invalid duration. Use e.g. `30m`, `1h` or `inf`."));
		return;
	}

	// already banned, the new ban replaces the old one (the old one stays in the history)
	const profile = await GetProfile(targetUser.id, interaction.guild.id);
	if (GetActiveBan(profile)) {
		await EditBan(interaction, interaction.guild, targetUser, targetMember, reason, duration);
		return;
	}

	// no member means they arent in the server, thats fine, its a preban and they get kicked when they join
	if (targetMember && !targetMember.kickable) {
		await interaction.editReply(Fail("I can't ban them, their role is above mine or they own the server."));
		return;
	}

	const expiresAt = ExpiresAt(duration);

	try {
		const dmSent = await SendModDm(
			targetUser,
			ModDm(COLORS.error, `🔨 Banned from ${interaction.guild.name}`, [
				{ name: "Reason", value: reason },
				{ name: "Ends", value: EndsText(expiresAt) },
				...(expiresAt ? [{ name: "Rejoin", value: `When it ends: ${SERVER_INVITE}` }] : []),
			], DM_FOOTER),
			"ban",
		);

		// get the channels to purge before the kick, after it we cant check what they could see
		const channelsToPurge =
			targetMember && deleteMessagesDuration && deleteMessagesDuration > 0
				? VisibleTextChannels(targetMember)
				: [];

		// save it in the moderation history (before the kick so they cant rejoin in between)
		const caseNumber = await AddModAction(targetUser.id, interaction.guild.id, {
			type: "softban",
			by: interaction.user.id,
			reason,
			until: UntilFromDuration(duration),
			...(dmSent ? {} : { dm: false }),
		});

		// without a saved case the ban doesn't exist, they would be able to join again
		if (caseNumber === null) {
			await interaction.editReply(Fail("Couldn't save the ban, so I didn't kick them. They may have gotten the DM, try again."));
			return;
		}

		// Kicks instead of banning to avoid IP-ban
		// the ban is saved, so if the kick fails they are kicked when they join the next time
		let kickFailed = false;
		if (targetMember) {
			await targetMember.kick(reason).catch((err) => {
				console.error(`Could not kick ${targetUser.tag} after saving the ban:`, err);
				kickFailed = true;
			});
		}

		await interaction.editReply(
			(kickFailed ? Warn : Ok)(
				`**${targetUser.tag}** was banned. (case #${caseNumber})` +
					(targetMember ? "" : "\nNot in the server, they'll be kicked if they join.") +
					(kickFailed ? "\nBan saved, but I couldn't kick them, do it by hand." : ""),
			),
		);

		await SendLog(interaction.client, interaction.guild.id, `${interaction.user.tag} has banned <@${targetUser.id}> until: ${LogEndsText(expiresAt)} for the reason: ${reason} (case #${caseNumber})`);

		if (channelsToPurge.length > 0 && deleteMessagesDuration) {
			const results = await PurgeChannels(
				channelsToPurge,
				targetUser.id,
				deleteMessagesDuration,
			);

			await SendLog(interaction.client, interaction.guild.id, `Deleted ${CountDeleted(results)} messages from <@${targetUser.id}> as part of the ban.`);
		}
	} catch (err) {
		console.error(err);
		await interaction.editReply(
			Fail(`Couldn't ban them, check my permissions.\n\`${err instanceof Error ? err.message : String(err)}\``),
		);
	}
};

/**
 * Replaces the active ban with a new reason and end
 */
async function EditBan(
	interaction: ChatInputCommandInteraction,
	guild: Guild,
	targetUser: User,
	targetMember: GuildMember | null,
	reason: string,
	duration: number,
) {
	const expiresAt = ExpiresAt(duration);

	// dm first so we know if it arrived before saving the case
	const dmSent = await SendModDm(
		targetUser,
		ModDm(COLORS.error, `🔨 Your ban on ${guild.name} was changed`, [
			{ name: "New reason", value: reason },
			{ name: "Now ends", value: EndsText(expiresAt) },
		], DM_FOOTER),
		"ban",
	);

	const caseNumber = await AddModAction(targetUser.id, guild.id, {
		type: "softban",
		by: interaction.user.id,
		reason,
		until: UntilFromDuration(duration),
		...(dmSent ? {} : { dm: false }),
	});
	if (caseNumber === null) {
		await interaction.editReply(Fail("Couldn't save the change, the ban is unchanged. They may have gotten the DM, try again."));
		return;
	}

	// someone with an active ban shouldn't be in the server, it happens if they joined while the bot or the database was down
	let stillInServer = "";
	let kickFailed = false;
	if (targetMember) {
		stillInServer = await targetMember
			.kick(reason)
			.then(() => "\nThey were still in the server, so I kicked them.")
			.catch(() => {
				kickFailed = true;
				return "\nThey're still in the server and I couldn't kick them, do it by hand.";
			});
	}

	await interaction.editReply(
		(kickFailed ? Warn : Ok)(`**${targetUser.tag}** was already banned, ban updated. (case #${caseNumber})${stillInServer}`),
	);

	SendLog(interaction.client, guild.id, `${interaction.user.tag} has edited the ban of <@${targetUser.id}>, now until: ${LogEndsText(expiresAt)} for the reason: ${reason} (case #${caseNumber})`);
}
