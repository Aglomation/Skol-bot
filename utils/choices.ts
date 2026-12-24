import type { AutocompleteInteraction } from "discord.js";
import { Cut } from "./format.js";

export const MAX_CHOICES = 25;
const MAX_CHOICE_LENGTH = 100;

export type Choice = { name: string; value: string };

export const ToChoice = (name: string, value = name): Choice => ({ name: Cut(name, MAX_CHOICE_LENGTH), value });

export const FindChoices = <T>(items: T[], typed: string, textOf: (item: T) => string, toChoice: (item: T) => Choice): Choice[] => {
	const search = typed.trim().toLowerCase();
	return items
		.filter((item) => textOf(item).toLowerCase().includes(search))
		.slice(0, MAX_CHOICES)
		.map(toChoice);
};

type Finder = (typed: string, interaction: AutocompleteInteraction<"cached">) => Promise<Choice[]> | Choice[];

export const Suggest =
	(finders: Record<string, Finder>) =>
	async (interaction: AutocompleteInteraction): Promise<void> => {
		const { name, value } = interaction.options.getFocused(true);
		await interaction.respond(interaction.inCachedGuild() && Object.hasOwn(finders, name) ? await finders[name](value, interaction) : []);
	};
