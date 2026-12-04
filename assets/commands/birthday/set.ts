import type {
	ChatInputCommandInteraction,
	GuildMember,
	SlashCommandSubcommandBuilder,
} from "discord.js";
import { EmbedBuilder, MessageFlags } from "discord.js";
import { FormatBirthday, HIDDEN_YEAR, TodayInSweden } from "../../../utils/birthdayUtils.js";
import { GetServerConfig } from "../../../utils/configManager.js";
import { GetProfile, PROFILE_FAILED, UpdateProfile } from "../../../utils/profileManager.js";
import { AnnounceBirthdays } from "../../repeating/birthday.js";
import { COLORS, Fail } from "../../../utils/embeds.js";
import { AgeOn } from "./shared.js";

// students outside this range typed the year wrong, teachers can be any age
const MIN_STUDENT_AGE = 13;
const MAX_STUDENT_AGE = 30;

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("set")
        .setDescription("Sets your birthday")
        .setDescriptionLocalizations({
            "sv-SE": "Ändrar din födelsedag",
        })
        .addStringOption((option) =>
            option
                .setName("date")
                .setDescription("Your birthday (YYYY-MM-DD)")
                .setDescriptionLocalizations({
                    "sv-SE": "Din födelsedag (ÅÅÅÅ-MM-DD)",
                })
                .setRequired(true),
		)
		.addBooleanOption((option) =>
			option
				.setName("hide_year")
				.setDescription("Don't save or show your birth year and age")
				.setDescriptionLocalizations({
					"sv-SE": "Spara och visa inte ditt födelseår och din ålder",
				}),
        );

export default async function set(
	interaction: ChatInputCommandInteraction
) {
	if (!interaction.guild) return;
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });
	const date = interaction.options.getString("date", true);
	const hideYear = interaction.options.getBoolean("hide_year") ?? false;
	const userId = interaction.user.id;
	const today = TodayInSweden();

	const [year, month, day] = date
		.match(/^(\d{4})-?(\d{2})-?(\d{2})$/)
		?.slice(1)
		.map(Number) || [null, null, null];

	if (!year || !month || !day) {
		await interaction.editReply(Fail("Invalid format, use **YYYY-MM-DD**."));
		return;
	}

	// no years in the future, and Date.UTC treats the years 0-99 as 1900-1999
	if (year < 1900 || year > today.year) {
		await interaction.editReply(Fail("Invalid year."));
		return;
	}

	// Date goes to the next month if the day is invalid for the month, check if the month rolled over.
	// it is saved as midnight UTC, so the day is the same whatever timezone the server or the person is in
	if (new Date(Date.UTC(year, month - 1, day)).getUTCMonth() !== month - 1) {
		await interaction.editReply(Fail("That day doesn't exist in that month."));
		return;
	}

	const age = AgeOn({ year, month, day }, today);
	const birthdaySeconds = Math.floor(Date.UTC(hideYear ? HIDDEN_YEAR : year, month - 1, day) / 1000);

	const teacherRoleId = await GetServerConfig(interaction.guild.id, "teacherRoleId");
	const isTeacher = !!teacherRoleId && (interaction.member as GuildMember).roles.cache.has(teacherRoleId);
	if ((age > MAX_STUDENT_AGE || age < MIN_STUDENT_AGE) && !isTeacher) {
		await interaction.editReply(Fail("Invalid year."));
		return;
	}

	const saved = await UpdateProfile(userId, interaction.guild.id, { birthday: birthdaySeconds });
	if (saved === PROFILE_FAILED) {
		await interaction.editReply(Fail("Couldn't save your birthday, try again later."));
		return;
	}

	const embed = new EmbedBuilder()
		.setTitle("🎂 Birthday set")
		.setDescription(
			hideYear
				? `**${FormatBirthday(birthdaySeconds)}**\n-# Birth year hidden`
				: `**${FormatBirthday(birthdaySeconds)}**\n-# Turning **${age + 1}** next`,
		)
		.setThumbnail(interaction.user.displayAvatarURL())
		.setFooter({ text: "Remove with /birthday clear" })
		.setColor(COLORS.success);

	await interaction.editReply({
		embeds: [embed]
	});

	// it is their birthday today, so they get their message now and not just at midnight
	// only theirs, everyone else already got theirs
	if (month === today.month && day === today.day) {
		const profile = await GetProfile(userId, interaction.guild.id);
		if (profile) await AnnounceBirthdays(interaction.client, interaction.guild, [profile]);
	}
}
