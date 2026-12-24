import type { GuildMember, SlashCommandSubcommandBuilder, User } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { PUNISHMENTS, TYPE_INFO } from "../../../features/modHistory.js";
import { Succeeded } from "../../../utils/async.js";
import { COLORS, Fail, Ok, Warn } from "../../../utils/embeds.js";
import { LogAction } from "../../../utils/logChannel.js";
import { ModDm, QUESTIONS_FOOTER, SendDirectMessage } from "../../../utils/modDm.js";
import type { ModActionType } from "../../../utils/moderationManager.js";
import { GetActiveBan, GetActiveMute, NoteBotTimeoutChange, VoidModAction } from "../../../utils/moderationManager.js";
import { UserOption } from "../../../utils/options.js";
import { CheckHierarchy } from "../../../utils/permissions.js";
import { GetProfile } from "../../../utils/profileManager.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";
import { CaseOption, NoCaseText } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("void")
		.setDescription("Void a case, it stays in the history but doesn't count anymore")
		.addUserOption(UserOption("User the case is about"))
		.addIntegerOption(CaseOption)
		.addStringOption((option) =>
			option
				.setName("reason")
				.setDescription("Why it's being voided")
				.setMaxLength(400)
				.setRequired(true),
		);

function DeniedText(interaction: GuildCommandInteraction, user: User, member: GuildMember | null): Problem | null {
	if (user.id === interaction.user.id) return "You can't void your own cases.";
	return member && CheckHierarchy(interaction.member, member);
}

async function EndTimeout(interaction: GuildCommandInteraction, member: GuildMember | null): Promise<{ note: string; failed: boolean }> {
	if (!member) return { note: "Not in the server, no timeout to remove.", failed: false };

	NoteBotTimeoutChange(interaction.guild.id, member.id);
	const removed = await Succeeded(member.timeout(null, `Mute voided by ${interaction.user.tag}`));
	return { note: removed ? "Their timeout was removed too." : "Couldn't remove their timeout, use `/mod unmute` if they're still muted.", failed: !removed };
}

function RevivedNote(voided: ModActionType, profile: UserProfile | null): string | null {
	const kind = voided === "mute" ? "mute" : "ban";
	const revived = voided === "mute" ? GetActiveMute(profile) : voided === "softban" ? GetActiveBan(profile) : null;
	return revived && `The older ${kind} in case **#${revived.number}** counts again. Use \`/mod un${kind}\` to end it.`;
}

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.BanMembers))) return;

	const guild = interaction.guild;
	const user = interaction.options.getUser("user", true);
	const caseNumber = interaction.options.getInteger("case", true);
	const reason = interaction.options.getString("reason", true);

	const member = await guild.members.fetch(user.id).catch(() => null);
	const denied = DeniedText(interaction, user, member);
	if (denied) {
		await interaction.editReply(Fail(denied));
		return;
	}

	const profile = await GetProfile(user.id, guild.id);
	const entry = profile?.moderation[caseNumber - 1];
	if (!entry) {
		await interaction.editReply(Fail(NoCaseText(user, caseNumber)));
		return;
	}
	if (entry.voided) {
		await interaction.editReply(Warn(`Case **#${caseNumber}** is already voided.`));
		return;
	}
	if (entry.type === "unmute" || entry.type === "unban") {
		const ended = entry.type === "unmute" ? "mute" : "ban";
		await interaction.editReply(Fail(`Voiding an ${entry.type} would turn the ${ended} back on. Use \`/mod ${ended}\` instead.`));
		return;
	}

	const wasActiveMute = GetActiveMute(profile)?.number === caseNumber;
	const label = TYPE_INFO[entry.type].label;
	if (!(await VoidModAction(user.id, guild.id, caseNumber, interaction.user.id, reason))) {
		await interaction.editReply(Fail("Couldn't void that case, check the console."));
		return;
	}

	const timeout = wasActiveMute ? await EndTimeout(interaction, member) : null;
	const revived = RevivedNote(entry.type, await GetProfile(user.id, guild.id));
	const lines = [`Voided case **#${caseNumber}** (${label}) for **${user.tag}**.`, timeout?.note, revived];
	await interaction.editReply((timeout?.failed || revived ? Warn : Ok)(lines.filter(Boolean).join("\n")));

	if (PUNISHMENTS.includes(entry.type)) {
		const fields = [
			{ name: "Case", value: `#${caseNumber} (${label})`, inline: true },
			{ name: "Voided by", value: interaction.user.tag, inline: true },
			{ name: "Reason", value: reason },
		];
		await SendDirectMessage(user, ModDm(COLORS.success, `Case voided in ${guild.name}`, fields, `It no longer counts in your history. ${QUESTIONS_FOOTER}`));
	}

	await LogAction(interaction, `voided case #${caseNumber} (${label}) for <@${user.id}> for the reason: ${reason}`);
}
