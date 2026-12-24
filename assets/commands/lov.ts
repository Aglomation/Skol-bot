import { EmbedBuilder, InteractionContextType, SlashCommandBuilder } from "discord.js";
import type { SchoolBreak } from "../../features/breaks.js";
import { BREAK_COLOR, BreakEnd, BreakStart, CityName, GetLbsFetchedAt, GetMemberCity, GetUpcomingBreaks, LasarstiderUrl } from "../../features/breaks.js";
import { CITIES } from "../../features/verify/options.js";
import { HOUR_MS } from "../../utils/duration.js";
import { Info } from "../../utils/embeds.js";
import { DiscordTime } from "../../utils/format.js";
import { Respond } from "../../utils/respond.js";

const MAX_LATER_BREAKS = 5;

const Dates = (schoolBreak: SchoolBreak) =>
	// BreakEnd is the midnight after the last day, an hour earlier is still that day
	schoolBreak.end ? `${DiscordTime(BreakStart(schoolBreak), "D")} to ${DiscordTime(BreakEnd(schoolBreak) - HOUR_MS, "D")}` : DiscordTime(BreakStart(schoolBreak), "D");

function Describe(schoolBreak: SchoolBreak, now: number): { title: string; text: string } {
	if (BreakStart(schoolBreak) > now) {
		return { title: schoolBreak.name, text: `Starts ${DiscordTime(BreakStart(schoolBreak), "R")}\n-# ${Dates(schoolBreak)}` };
	}

	const end = BreakEnd(schoolBreak);
	return {
		title: `${schoolBreak.name} right now`,
		text: schoolBreak.end ? `School starts again ${DiscordTime(end, "R")} (${DiscordTime(end, "D")}).` : "Enjoy it!",
	};
}

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("lov")
		.setDescription("How long until the next school break")
		.setContexts(InteractionContextType.Guild)
		.addStringOption((option) =>
			option
				.setName("city")
				.setDescription("Another school than your own")
				.addChoices(CITIES.map((city) => ({ name: city.label, value: city.key }))),
		),

	async execute(interaction: GuildCommandInteraction) {
		const city = interaction.options.getString("city") ?? GetMemberCity(interaction.member);
		const now = Date.now();
		const [next, ...later] = await GetUpcomingBreaks(interaction.guild.id, city, now);

		if (!next) {
			const why = city ? `No breaks are known for **${CityName(city)}** yet.\n-# lbs.se might not have next year's dates up yet, ask staff if this looks wrong.` : "Pick a city with the `city` option, or get a city role when you verify.";
			await Respond(interaction, Info(why, "Lov"));
			return;
		}

		const { title, text } = Describe(next, now);
		const embed = new EmbedBuilder().setColor(BREAK_COLOR).setAuthor({ name: CityName(city) }).setTitle(title).setDescription(text);

		if (later.length > 0) {
			embed.addFields({
				name: "After that",
				value: later
					.slice(0, MAX_LATER_BREAKS)
					.map((schoolBreak) => `**${schoolBreak.name}** ${DiscordTime(BreakStart(schoolBreak), "D")} · ${DiscordTime(BreakStart(schoolBreak), "R")}`)
					.join("\n"),
			});
		}

		const url = city ? LasarstiderUrl(city) : null;
		const fetchedAt = city ? await GetLbsFetchedAt(city) : null;
		const fromLbs = [next, ...later.slice(0, MAX_LATER_BREAKS)].some((schoolBreak) => schoolBreak.id.startsWith("lbs-"));
		if (url && fetchedAt && fromLbs) {
			embed.setURL(url).setFooter({ text: "From the läsårstider on lbs.se" }).setTimestamp(fetchedAt);
		}

		await interaction.reply({ embeds: [embed] });
	},
};

export default command;
