import type { ChatInputCommandInteraction, GuildMember, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from "discord.js";
import { COLORS, Fail, Ok, Warn } from "../../../utils/embeds.js";
import { SendLog } from "../../../utils/logChannel.js";
import { GetActiveMute, VoidModAction } from "../../../utils/moderationManager.js";
import { CheckHierarchy, HasPermission } from "../../../utils/permissions.js";
import { GetProfile } from "../../../utils/profileManager.js";
import { TYPE_INFO } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("void")
		.setDescription("Void a case, it stays in the history but doesn't count anymore")
		.addUserOption((option) =>
			option.setName("user").setDescription("User the case is about").setRequired(true),
		)
		.addIntegerOption((option) =>
			option
				.setName("case")
				.setDescription("The case number (#1, #2...) from /moderation history")
				.setMinValue(1)
				.setRequired(true),
		)
		.addStringOption((option) =>
			option
				.setName("reason")
				.setDescription("Why it's being voided")
				.setMaxLength(400)
				.setRequired(true),
		);

export default async function command(
	interaction: ChatInputCommandInteraction
) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	// voiding someone elses case needs more than just being able to mute
	if (!(await HasPermission(interaction, PermissionFlagsBits.BanMembers))) return;

	const user = interaction.options.getUser("user", true);
	const caseNumber = interaction.options.getInteger("case", true);
	const reason = interaction.options.getString("reason", true);

	// nobody voids their own cases, or the cases of someone above them
	const target = await interaction.guild.members.fetch(user.id).catch(() => null);
	const denied = user.id === interaction.user.id
		? "You can't void your own cases."
		: target ? CheckHierarchy(interaction.member as GuildMember, target) : null;
	if (denied) {
		await interaction.editReply(Fail(denied));
		return;
	}

	const profile = await GetProfile(user.id, interaction.guild.id);
	const entry = profile?.moderation[caseNumber - 1];

	if (!entry) {
		await interaction.editReply(Fail(`**${user.tag}** has no case **#${caseNumber}**.`));
		return;
	}

	if (entry.voided) {
		await interaction.editReply(Warn(`Case **#${caseNumber}** is already voided.`));
		return;
	}

	const wasActiveMute = GetActiveMute(profile)?.number === caseNumber;
	const label = TYPE_INFO[entry.type].label;

	const voided = await VoidModAction(user.id, interaction.guild.id, caseNumber, interaction.user.id, reason);
	if (!voided) {
		await interaction.editReply(Fail("Couldn't void that case, check the console."));
		return;
	}

	// voiding a mute that is still going also removes the timeout in discord
	let extra = "";
	let timeoutFailed = false;
	if (wasActiveMute) {
		const member = await interaction.guild.members.fetch(user.id).catch(() => null);
		const removed = await member?.timeout(null, `Mute voided by ${interaction.user.tag}`).then(() => true).catch(() => false);
		if (!member) extra = "\nNot in the server, no timeout to remove.";
		else if (removed) extra = "\nTheir timeout was removed too.";
		else {
			extra = "\nCouldn't remove their timeout, use /unmute if they're still muted.";
			timeoutFailed = true;
		}
	}

	await interaction.editReply(
		(timeoutFailed ? Warn : Ok)(`Voided case **#${caseNumber}** (${label}) for **${user.tag}**.${extra}`),
	);
	const dm = new EmbedBuilder()
		.setColor(COLORS.success)
		.setTitle(`🧹 Case voided in ${interaction.guild.name}`)
		.addFields(
			{ name: "Case", value: `#${caseNumber} (${label})`, inline: true },
			{ name: "Voided by", value: interaction.user.tag, inline: true },
			{ name: "Reason", value: reason },
		)
		.setFooter({ text: "It no longer counts in your history. Questions? Reply here and the staff will see it." });
	await user.send({ embeds: [dm] }).catch(() => {
		console.warn(`Could not send DM to ${user.tag} (${user.id}) about their voided case.`);
	});

	await SendLog(interaction.client, interaction.guild.id, `${interaction.user.tag} voided case #${caseNumber} (${label}) for <@${user.id}> for the reason: ${reason}`);
}
