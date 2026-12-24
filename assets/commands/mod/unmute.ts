import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { COLORS, Fail, Warn } from "../../../utils/embeds.js";
import { ModDm, SendDirectMessage } from "../../../utils/modDm.js";
import { GetActiveMute, NoteBotTimeoutChange } from "../../../utils/moderationManager.js";
import { UserOption } from "../../../utils/options.js";
import { GetProfile } from "../../../utils/profileManager.js";
import { AnnounceOption, FinishModRequest, ReasonOption, RecordCase, StartModRequest } from "./shared.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("unmute")
		.setDescription("Remove a user's timeout")
		.addUserOption(UserOption("User to unmute"))
		.addStringOption(ReasonOption("unmute"))
		.addBooleanOption(AnnounceOption);

export default async function command(interaction: GuildCommandInteraction) {
	const request = await StartModRequest(interaction, PermissionFlagsBits.ModerateMembers);
	if (!request) return;

	const { member, user, guild, reason } = request;

	const profile = await GetProfile(user.id, guild.id);
	if (!GetActiveMute(profile) && !member?.isCommunicationDisabled()) {
		await interaction.editReply(Warn(member ? "They aren't muted." : "They aren't in the server and have no active mute."));
		return;
	}

	try {
		NoteBotTimeoutChange(guild.id, user.id);
		await member?.timeout(null, `Unmuted by ${interaction.user.tag} for the reason: ${reason}`);

		const dm = await SendDirectMessage(
			user,
			ModDm(COLORS.success, `🔊 Unmuted in ${guild.name}`, [{ name: "Reason", value: reason }], "You can talk again."),
		);

		const caseNumber = await RecordCase(request, "unmute", { dm });
		await FinishModRequest(request, caseNumber, {
			done: "unmuted",
			unsaved: "their history still says muted",
			notes: [member ? null : "Not in the server, they won't be muted when they join."],
		});
	} catch (error) {
		console.error(error);
		await interaction.editReply(Fail("Couldn't unmute them, check that my role is high enough."));
	}
}
