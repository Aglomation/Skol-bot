import type { SlashCommandSubcommandBuilder } from "discord.js";
import { PermissionFlagsBits } from "discord.js";
import { EditSticky } from "../../../../features/stickyEditor.js";
import { PickedTextChannel, TextChannelOption } from "../../../../utils/channels.js";
import { Fail } from "../../../../utils/embeds.js";
import { BotPermissionProblem, HasPermission } from "../../../../utils/permissions.js";
import { Respond } from "../../../../utils/respond.js";

const NEEDED_PERMISSIONS = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.SendMessages,
	PermissionFlagsBits.ManageMessages,
	PermissionFlagsBits.EmbedLinks,
	PermissionFlagsBits.AttachFiles,
];

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("set")
		.setDescription("Set or edit the sticky message of a channel, with a preview to change the color and images")
		.addChannelOption(TextChannelOption);

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await HasPermission(interaction, PermissionFlagsBits.Administrator))) return;

	const channel = PickedTextChannel(interaction);
	if (!channel) {
		await Respond(interaction, Fail("A sticky message only works in text and announcement channels."));
		return;
	}
	const problem = BotPermissionProblem(channel, NEEDED_PERMISSIONS);
	if (problem) {
		await Respond(interaction, Fail(problem));
		return;
	}

	await EditSticky(interaction, channel, "text");
}
