import type { SlashCommandSubcommandBuilder } from "discord.js";
import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { BLOCKED_WORD_TEXT, FindBlockedWord } from "../../../features/automod.js";
import { DURATION_HELP, GIVEAWAY_LENGTH, GiveawayLink, MAX_WINNERS, StartGiveaway } from "../../../features/giveaway.js";
import { TEXT_CHANNEL_TYPES, TextChannelOption } from "../../../utils/channels.js";
import { ParseDuration } from "../../../utils/duration.js";
import { Fail, Ok } from "../../../utils/embeds.js";
import { CouldNot } from "../../../utils/errorText.js";
import { LogAction, SendRoutineLog } from "../../../utils/logChannel.js";
import { CheckVerified, PostProblem } from "../../../utils/permissions.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("start")
		.setDescription("Start a giveaway, people enter with a button")
		.addStringOption((option) =>
			option.setName("prize").setDescription("What the winner gets").setMaxLength(200).setRequired(true),
		)
		.addStringOption((option) =>
			option.setName("duration").setDescription("How long it runs, like 30m, 2h or 1d").setRequired(true),
		)
		.addIntegerOption((option) =>
			option.setName("winners").setDescription("How many winners (default 1)").setMinValue(1).setMaxValue(MAX_WINNERS),
		)
		.addChannelOption(TextChannelOption)
		.addRoleOption((option) =>
			option.setName("role").setDescription("Only members with this role can enter"),
		);

export default async function command(interaction: GuildCommandInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	if (!(await CheckVerified(interaction))) return;

	const prize = interaction.options.getString("prize", true).trim();
	const durationMs = ParseDuration(interaction.options.getString("duration", true), GIVEAWAY_LENGTH);
	const channel = interaction.options.getChannel("channel", false, TEXT_CHANNEL_TYPES) ?? interaction.channel;
	if (!prize) {
		await interaction.editReply(Fail("The prize can't be empty."));
		return;
	}
	if (durationMs === null) {
		await interaction.editReply(Fail(DURATION_HELP));
		return;
	}
	if (await FindBlockedWord(interaction.guild.id, prize)) {
		await interaction.editReply(Fail(BLOCKED_WORD_TEXT));
		return;
	}
	if (!channel) {
		await interaction.editReply(Fail("I can't see this channel."));
		return;
	}

	// the winners are announced as a reply, that needs the message history
	const problem = PostProblem(channel, interaction.member, [PermissionFlagsBits.ReadMessageHistory]);
	if (problem) {
		await interaction.editReply(Fail(problem));
		return;
	}

	try {
		const role = interaction.options.getRole("role");
		const isEveryone = role?.id === interaction.guild.id;
		const giveaway = await StartGiveaway(channel, {
			ownerId: interaction.user.id,
			prize,
			winnerCount: interaction.options.getInteger("winners") ?? 1,
			endsAt: Date.now() + durationMs,
			roleId: role && !isEveryone ? role.id : null,
		});

		await interaction.editReply(Ok(`Giveaway posted: ${GiveawayLink(giveaway)}`));
		await LogAction(interaction, `started a giveaway for **${prize}** in <#${channel.id}>. ${GiveawayLink(giveaway)}`, SendRoutineLog);
	} catch (error) {
		await interaction.editReply(Fail(CouldNot("start the giveaway", error)));
	}
}
