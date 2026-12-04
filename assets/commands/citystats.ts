import { existsSync, mkdirSync } from "node:fs";
import fs from "node:fs/promises";
import type { ChatInputCommandInteraction, Guild } from "discord.js";
import { EmbedBuilder, InteractionContextType, MessageFlags, SlashCommandBuilder } from "discord.js";
import { GetServerConfig } from "../../utils/configManager.js";
import { COLORS, Fail, Warn } from "../../utils/embeds.js";
import { FormatGrowth, GetSnapshots } from "../../utils/memberHistory.js";
import { GetRoleUserCount } from "../../utils/memberUtils.js";
import { YEARS } from "../../utils/verifyOptions.js";

// the year roles from the verify options (26, 25, 24, 23, 22), not the teacher one
const STUDENT_YEARS = YEARS.filter((year) => year.roleId && /^\d+$/.test(year.key));
// the ones that still go to the school
const CURRENT_YEARS = STUDENT_YEARS.filter((year) => !year.alumni);

const CACHE_FOLDER = "./cache";
const SCHOOLS_FILE = "./cache/schools.json";

// the student count of a school is for all 3 years, one year is roughly a third
const YEARS_PER_SCHOOL = 3;

interface FinalSchoolData {
	name: string;
	activeCount: number;
	studentCount: number;
	percentage: number;
}

function LeaderboardPosition(position: number): string {
	switch (position) {
		case 1: return "🥇";
		case 2: return "🥈";
		case 3: return "🥉";
		default: return position.toString();
	}
}

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("citystats")
		.setDescription("Get the current amount of members per region")
		.setContexts(InteractionContextType.Guild)
		.addStringOption((option) =>
			option
				.setName("order")
				.setDescription("Order the leaderboard by specific year")
				.addChoices(
					{ name: "Nuvarande", value: "current" },
					{ name: "Total", value: "all" },
					{ name: "Åk 26", value: "åk26" },
					{ name: "Åk 25", value: "åk25" },
					{ name: "Åk 24", value: "åk24" },
					{ name: "Åk 23", value: "åk23" },
					{ name : "Åk 22", value: "åk22" },
				)
		)
		.addIntegerOption((option) =>
			option
				.setName("growth")
				.setDescription("Show how many verified members each city got over the last days instead")
				.addChoices(
					{ name: "7 days", value: 7 },
					{ name: "30 days", value: 30 },
					{ name: "90 days", value: 90 },
				)
		),

	async execute(interaction: ChatInputCommandInteraction) {
		if (!interaction.guild) return;

		await interaction.deferReply({ flags: MessageFlags.Ephemeral });

		const growth = interaction.options.getInteger("growth");
		if (growth) {
			await ReplyGrowth(interaction, interaction.guild, growth);
			return;
		}

		const order = interaction.options.getString("order") ?? "current";
		const isAll = order === "all";
		const isCurrent = order === "current";
		const isOneYear = !isAll && !isCurrent;

		const verifiedRoleId = await GetServerConfig(interaction.guild.id, "verifiedRoleId");
		if (!verifiedRoleId) {
			await interaction.editReply(Fail("The verified role isn't set up."));
			return;
		}

		// the counts come from the cache, so everyone has to be in it
		if (interaction.guild.members.cache.size < interaction.guild.memberCount) {
			await interaction.guild.members.fetch().catch((error) => console.error("Could not fetch the members for /citystats:", error));
		}

		// which year roles are counted
		const years = isAll
			? STUDENT_YEARS
			: isCurrent
				? CURRENT_YEARS
				: STUDENT_YEARS.filter((year) => `åk${year.key}` === order);

		if (!existsSync(CACHE_FOLDER)) mkdirSync(CACHE_FOLDER);

		if (!existsSync(SCHOOLS_FILE)) {
			await interaction.editReply(Fail("No school data in the cache."));
			return;
		}

		const schoolData = JSON.parse(await fs.readFile(SCHOOLS_FILE, "utf-8")) as Record<string, { id: string; studentCount: number }>;

		const finalSchoolData: FinalSchoolData[] = [];
		let totalMembersForFilter = 0;
		let totalStudentsCapacity = 0;

		for (const [key, roleData] of Object.entries(schoolData)) {
			// members with the city role and the verified role and the year role, added up for every year
			const activeCount = years.reduce(
				(total, year) => total + GetRoleUserCount(interaction.guild, roleData.id, false, [verifiedRoleId, year.roleId as string]),
				0,
			);

			const studentCount = isOneYear ? roleData.studentCount / YEARS_PER_SCHOOL : roleData.studentCount;
			const percentage = studentCount > 0 ? (activeCount / studentCount) * 100 : 0;

			totalMembersForFilter += activeCount;
			totalStudentsCapacity += studentCount;

			finalSchoolData.push({
				name: key,
				activeCount,
				studentCount: roleData.studentCount,
				percentage,
			});
		}

		finalSchoolData.sort((a, b) => (isCurrent ? b.percentage - a.percentage : b.activeCount - a.activeCount));

		const overallParticipation = totalStudentsCapacity > 0
			? (totalMembersForFilter / totalStudentsCapacity) * 100
			: 0;

		const fields = finalSchoolData.map((school, index) => ({
			name: `${LeaderboardPosition(index + 1)} ${school.name}`,
			value: isAll
				? `\`👥 (${school.activeCount})\``
				: isCurrent
					? `\`👥(${school.activeCount}) • 🏫(${school.studentCount}) • ${Math.round(school.percentage)}%\``
					: `\`👥(${school.activeCount}) • 🏫(≈${Math.round(school.studentCount / YEARS_PER_SCHOOL)}) • ${Math.round(school.percentage)}%\``,
			inline: false,
		}));

		const embed = new EmbedBuilder()
			.setTitle(`🏙️ Deltagare per stad (${isAll ? "Total" : isCurrent ? "Nuvarande" : order}) ( ♻️ ${isCurrent ? "%" : "Antal"} )`)
			.setDescription(
				isAll
					? `Servermedlemmar: **${totalMembersForFilter}**`
					: isCurrent
						? `Servermedlemmar: **${totalMembersForFilter}** • Nationell total: **${totalStudentsCapacity}** • Deltagande: **≈${Math.round(overallParticipation)}%**`
						: `Servermedlemmar: **${totalMembersForFilter}** • Nationell total: **≈${Math.round(totalStudentsCapacity)}** • Deltagande: **≈${Math.round(overallParticipation)}%**`
			)
			.addFields(fields)
			.setColor(COLORS.info)
			.setThumbnail(interaction.guild.iconURL())
			.setTimestamp()
			.setFooter({ text: `Data: Skolverket API ${isOneYear ? "& Guessing " : ""}🥵` });

		await interaction.editReply({ embeds: [embed] });
	},
};

/**
 * How many verified members each city got over the last days, from the daily snapshots
 */
async function ReplyGrowth(interaction: ChatInputCommandInteraction, guild: Guild, days: number) {
	const snapshots = await GetSnapshots(guild.id, days);
	if (snapshots.length < 2) {
		await interaction.editReply(Warn("Not enough history yet, it saves once a day."));
		return;
	}

	const embed = new EmbedBuilder()
		.setTitle(`📈 Verifierade per stad, ${days} dagar`)
		.setDescription(`\`\`\`\n${FormatGrowth(snapshots).join("\n")}\n\`\`\``)
		.setFooter({ text: `${snapshots[0][0]} till ${snapshots[snapshots.length - 1][0]}` })
		.setColor(COLORS.info);

	await interaction.editReply({ embeds: [embed] });
}

export default command;
