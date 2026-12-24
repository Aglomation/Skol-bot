import type { SlashCommandIntegerOption, SlashCommandStringOption, User } from "discord.js";
import { TYPE_INFO } from "../../../features/modHistory.js";

export const TypeOption = (option: SlashCommandStringOption) =>
	option
		.setName("type")
		.setDescription("Only show one type")
		.addChoices(...Object.entries(TYPE_INFO).map(([value, { label }]) => ({ name: label, value })));

export const CaseOption = (option: SlashCommandIntegerOption) =>
	option.setName("case").setDescription("The case number (#1, #2...) from /moderation history").setMinValue(1).setRequired(true);

export const DEFAULT_DAYS = 30;

export const DaysOption = (verb: string) => (option: SlashCommandIntegerOption) =>
	option.setName("days").setDescription(`How many days back to ${verb} (default ${DEFAULT_DAYS})`).setMinValue(1).setMaxValue(3650);

export const NoCaseText = (user: User, caseNumber: number): string => `**${user.tag}** has no case **#${caseNumber}**.`;
