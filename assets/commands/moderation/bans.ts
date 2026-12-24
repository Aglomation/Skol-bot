import type { SlashCommandSubcommandBuilder } from "discord.js";
import { EmbedBuilder, PermissionFlagsBits } from "discord.js";
import { FormatAction, MakePages, SendPages } from "../../../features/modHistory.js";
import { COLORS, Info } from "../../../utils/embeds.js";
import type { ServerAction } from "../../../utils/moderationManager.js";
import { FlattenActions, GetActiveBan, GetModProfiles } from "../../../utils/moderationManager.js";
import { StartStaffCommand } from "../../../utils/subcommands.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
	subcommand
		.setName("bans")
		.setDescription("See the latest bans")
		.addBooleanOption((option) =>
			option
				.setName("active")
				.setDescription("Only show bans that are active right now")
				.setRequired(false),
		);

export default async function command(interaction: GuildCommandInteraction) {
	if (!(await StartStaffCommand(interaction, PermissionFlagsBits.ModerateMembers))) return;

	const onlyActive = interaction.options.getBoolean("active") ?? false;

	const profiles = await GetModProfiles(interaction.guild.id, ["softban"]);

	const activeBans = new Map(profiles.map((profile) => [profile.userId, GetActiveBan(profile)?.number]));
	const IsActive = (entry: ServerAction) => activeBans.get(entry.userId) === entry.number;

	const entries = FlattenActions(profiles)
		.filter((entry) => entry.action.type === "softban" && !entry.action.voided)
		.filter((entry) => !onlyActive || IsActive(entry))
		.slice(0, 100);

	if (entries.length === 0) {
		await interaction.editReply(Info(onlyActive ? "Nobody is banned right now." : "No bans found."));
		return;
	}

	const lines = entries.map((entry) => `${IsActive(entry) ? "🔴" : "⚪"} ${FormatAction(entry, { userId: entry.userId })}`);
	const pages = MakePages(lines).map((page) => `🔴 active • ⚪ ended\n\n${page}`);

	const embed = new EmbedBuilder().setTitle(onlyActive ? "Active bans" : "Latest bans").setColor(COLORS.error);
	await SendPages(interaction, embed, pages, `${entries.length} entries`);
}
