import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from "discord.js";
import { GetPoll } from "../../../features/poll.js";
import { COLORS, Fail } from "../../../utils/embeds.js";
import { Cut } from "../../../utils/format.js";

// an embed field takes 1024 characters, the description 4096
const FIELD_LENGTH = 1024;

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
	if (poll.anonymous) {
		await interaction.editReply(Fail("🕵️ That poll is anonymous, nobody can see who voted."));
		return;
	}
	// who voted for what would give the hidden numbers away, only the admins can look before it ends
	if (poll.hideResults && !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
		await interaction.editReply(Fail("🙈 That poll hides its results until it ends."));
		return;
	}

	const byOption = poll.options.map(() => [] as string[]);
	for (const [userId, picked] of Object.entries(poll.votes)) for (const i of picked) byOption[i]?.push(`<@${userId}>`);

	// 25 fields fit, one per option
	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle(Cut(`📊 ${poll.question}`, 256))
		.addFields(
			poll.options.map((option, i) => ({
				name: Cut(`${i + 1}. ${option} (${byOption[i]?.length ?? 0})`, 256),
				value: Cut(byOption[i]?.join(" ") || "-# Nobody", FIELD_LENGTH),
			})),
		);
	await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}
