import type { SlashCommandUserOption } from "discord.js";

export const UserOption = (description: string) => (option: SlashCommandUserOption) => option.setName("user").setDescription(description).setRequired(true);
