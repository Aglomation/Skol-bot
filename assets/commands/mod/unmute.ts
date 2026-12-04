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
import { AddModAction, GetActiveMute } from "../../../utils/moderationManager.js";
import { HasPermission } from "../../../utils/permissions.js";
import { GetProfile } from "../../../utils/profileManager.js";
import { ModDm, SendModDm } from "../moderation/shared.js";
import { DeferForAnnounce, IsDenied } from "./shared.js";


export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
		.setName("unmute")
		.setDescription("Unmutes a user (timeout)")
		.addUserOption((option) =>
			option.setName("user").setDescription("User to unmute").setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("reason")
				.setDescription("Reason for the unmute")
				.setMaxLength(400)
				.setRequired(true),
		)
		.addBooleanOption((option) =>
			option
				.setName("announce")
				.setDescription("Whether to send the unmute command publicly or not")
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

	// someone that left can still have a mute going, it is put back when they join, so this is how it is cleared
	const profile = await GetProfile(user.id, interaction.guild.id);
	if (!member && !GetActiveMute(profile)) {
		await interaction.editReply(Warn("They aren't in the server and have no active mute."));
		return;
	}

	if (await IsDenied(interaction, member)) return;

	try {
		await member?.timeout(
			null,
			`Unmuted by ${interaction.user.tag} for the reason: ${reason}`,
		);

		const dmSent = await SendModDm(
			user,
			ModDm(COLORS.success, `🔊 Unmuted in ${interaction.guild.name}`, [
				{ name: "Reason", value: reason },
			], "You can talk again :D"),
		);

		// save it in the moderation history
		const caseNumber = await AddModAction(user.id, interaction.guild.id, {
			type: "unmute",
			by: interaction.user.id,
			reason,
			...(dmSent ? {} : { dm: false }),
		});

		await interaction.editReply(
			(caseNumber === null ? Warn : Ok)(
				`**${user.tag}** was unmuted. (case #${caseNumber ?? "?"})` +
					(caseNumber === null ? "\nCouldn't save it, so their history still says muted." : "") +
					(member ? "" : "\nNot in the server, they won't be muted when they join."),
			),
		);

		await SendLog(interaction.client, interaction.guild.id, `${interaction.user.tag} has unmuted <@${user.id}> for the reason: ${reason} (case #${caseNumber ?? "?"})`);
	} catch (err) {
		console.error(err);
		await interaction.editReply(Fail("Couldn't unmute them, check that my role is high enough."));
	}
};
