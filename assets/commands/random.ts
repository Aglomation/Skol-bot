import { randomInt } from "node:crypto";
import { escapeMarkdown, InteractionContextType, MessageFlags, SlashCommandBuilder } from "discord.js";
import { BLOCKED_WORD_TEXT, FindBlockedWord } from "../../features/automod.js";
import { Fail, Info } from "../../utils/embeds.js";
import { SplitList } from "../../utils/format.js";
import { SendPermission } from "../../utils/permissions.js";
import { Respond } from "../../utils/respond.js";

function Draw(input: string): { title: string; result: string } | null {
	if (!input) return { title: "Coin flip", result: randomInt(2) === 0 ? "Heads" : "Tails" };

	const range = input.match(/^(\d{1,9})\s*-\s*(\d{1,9})$/);
	if (range) {
		const [low, high] = [Number(range[1]), Number(range[2])].sort((a, b) => a - b);
		return { title: `${low} to ${high}`, result: String(randomInt(low, high + 1)) };
	}

	const options = SplitList(input, ",");
	if (options.length < 2) return null;
	// so nobody can make the bot post a link that hides where it goes
	return { title: `Picked from ${options.length}`, result: escapeMarkdown(options[randomInt(options.length)]).replaceAll("[", "\\[") };
}

const command: Command = {
	data: new SlashCommandBuilder()
		.setName("random")
		.setDescription("Flip a coin, roll a number or pick between things")
		.setContexts(InteractionContextType.Guild)
		.addStringOption((option) => option.setName("from").setDescription("Like pizza, tacos or 1-20. Empty flips a coin").setMaxLength(500)),

	async execute(interaction: GuildCommandInteraction) {
		const input = interaction.options.getString("from")?.trim() ?? "";

		const blocked = input ? await FindBlockedWord(interaction.guildId, input) : null;
		const draw = blocked ? null : Draw(input);
		if (!draw) {
			const why = blocked ? BLOCKED_WORD_TEXT : "Give at least two things with commas between, or a range like `1-20`.";
			await Respond(interaction, Fail(why));
			return;
		}

		const canWrite = interaction.channel?.permissionsFor(interaction.member).has(SendPermission(interaction.channel));
		await interaction.reply({ ...Info(`**${draw.result}**`, draw.title), flags: canWrite ? undefined : MessageFlags.Ephemeral });
	},
};

export default command;
