import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from "discord.js";
import { COLORS, Fail, Ok } from "../../../utils/embeds.js";
import { SendLog } from "../../../utils/logChannel.js";
import { HasPermission } from "../../../utils/permissions.js";

// a message option can be 6000 characters, a DM this long is already a wall of text
const MAX_MESSAGE_LENGTH = 1500;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("senddm")
		.setDescription("Send a DM to anyone from the bot, they can answer it and the staff will see the answer")
		.addUserOption((option) =>
			option.setName("user").setDescription("Who gets the message, paste their id if they left the server").setRequired(true),
		)
		.addStringOption((option) =>
			option.setName("message").setDescription("What to say").setMaxLength(MAX_MESSAGE_LENGTH).setRequired(true),
		)
		.addBooleanOption((option) =>
			option.setName("show_name").setDescription("Show your name in the DM, otherwise it comes from the whole staff"),
		);

// the person can see it is from the staff of this server, and that what they answer is read (DMs to the bot are forwarded)
function BuildDirectMessage(serverName: string, message: string, senderName: string | null): EmbedBuilder {
	const sender = senderName ? `Sent by ${senderName} • ` : "";
	return new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle(`📨 Message from the staff of ${serverName}`)
		.setDescription(message)
		.setFooter({ text: `${sender}Reply here and the staff will see it.` });
}

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	if (!(await HasPermission(interaction, PermissionFlagsBits.Administrator))) return;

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
	const delivered = await user.send({ embeds: [embed], allowedMentions: { parse: [] } }).then(
		() => true,
		() => false,
	);

	// the log always says who sent it, also when the DM itself doesn't
	await SendLog(
		interaction.client,
		interaction.guild.id,
		`${interaction.user.tag} sent a DM to <@${user.id}> (${delivered ? "delivered" : "not delivered"}, ${showName ? "name shown" : "anonymous"}):\n${message}`,
	);

	// discord often blocks a DM to someone who doesn't share a server with the bot, which is the case for people who left or were banned
	await interaction.editReply(
		delivered
			? Ok(`Sent the DM to <@${user.id}>.`)
			: Fail(`Couldn't DM <@${user.id}>. Their DMs are closed, they blocked me, or we don't share a server anymore.`),
	);
}
