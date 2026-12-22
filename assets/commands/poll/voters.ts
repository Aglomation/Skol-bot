import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from "discord.js";
import { CanSeeVoters, GetPoll } from "../../../features/poll.js";
import { COLORS, Fail } from "../../../utils/embeds.js";
import { Cut } from "../../../utils/format.js";

const MAX_TITLE_LENGTH = 256;
const MAX_FIELD_VALUE_LENGTH = 1024;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("voters")
		.setDescription("See who voted for what in a poll that isn't anonymous (hidden ones: admins only)")
		.addStringOption((option) => option.setName("poll").setDescription("The poll").setAutocomplete(true).setRequired(true));

export default async function command(interaction: ChatInputCommandInteraction) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const poll = await GetPoll(interaction.options.getString("poll", true));
	if (!poll || poll.guildId !== interaction.guild.id) {
		await interaction.editReply(Fail("Poll not found, pick one from the list."));
		return;
	}
	if (!CanSeeVoters(poll, interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ?? false)) {
		await interaction.editReply(Fail(poll.anonymous ? "🕵️ That poll is anonymous, nobody can see who voted." : "🙈 That poll hides its results until it ends."));
		return;
	}

	const votersByOption = poll.options.map((_, index) =>
		Object.entries(poll.picks)
			.filter(([, picks]) => picks.includes(index))
			.map(([userId]) => `<@${userId}>`),
	);
	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle(Cut(`📊 ${poll.question}`, MAX_TITLE_LENGTH))
		.addFields(
			poll.options.map((option, index) => ({
				name: Cut(`${index + 1}. ${option} (${votersByOption[index]?.length ?? 0})`, MAX_TITLE_LENGTH),
				value: Cut(votersByOption[index]?.join(" ") || "-# Nobody", MAX_FIELD_VALUE_LENGTH),
			})),
		);
	await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}
