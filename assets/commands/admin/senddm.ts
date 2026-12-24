import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, PermissionFlagsBits } from "discord.js";
import { COLORS, Fail, Ok } from "../../../utils/embeds.js";
import { LogAction } from "../../../utils/logChannel.js";
import { REPLY_TEXT, SendDirectMessage } from "../../../utils/modDm.js";
import { UserOption } from "../../../utils/options.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";

const MAX_MESSAGE_LENGTH = 1500;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("senddm")
		.setDescription("Send a DM to anyone from the bot, they can answer it and the staff will see the answer")
		.addUserOption(UserOption("Who gets the message, paste their id if they left the server"))
		.addStringOption((option) =>
			option.setName("message").setDescription("What to say").setMaxLength(MAX_MESSAGE_LENGTH).setRequired(true),
		)
		.addBooleanOption((option) =>
			option.setName("show_name").setDescription("Show your name in the DM, otherwise it comes from the whole staff"),
		);

function BuildDirectMessage(serverName: string, message: string, senderName: string | null): EmbedBuilder {
	const sender = senderName ? `Sent by ${senderName} • ` : "";
	return new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle(`Message from the staff of ${serverName}`)
		.setDescription(message)
		.setFooter({ text: `${sender}${REPLY_TEXT}` });
}

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.Administrator))) return;

	const user = interaction.options.getUser("user", true);
	const message = interaction.options.getString("message", true).trim();
	const showName = interaction.options.getBoolean("show_name") ?? false;

	if (user.bot) {
		await interaction.editReply(Fail("I can't DM a bot."));
		return;
	}
	if (!message) {
		await interaction.editReply(Fail("The message is empty."));
		return;
	}

	const embed = BuildDirectMessage(interaction.guild.name, message, showName ? interaction.user.displayName : null);
	const delivered = await SendDirectMessage(user, embed);

	await LogAction(
		interaction,
		`sent a DM to <@${user.id}> (${delivered ? "delivered" : "not delivered"}, ${showName ? "name shown" : "anonymous"}):\n${message}`,
	);

	await interaction.editReply(
		delivered
			? Ok(`Sent the DM to <@${user.id}>.`)
			: Fail(`Couldn't DM <@${user.id}>. Their DMs are closed, they blocked me, or we don't share a server anymore.`),
	);
}
