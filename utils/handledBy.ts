import type { Embed } from "discord.js";
import { EmbedBuilder } from "discord.js";

const NAME = "Handled by";
const VALUE = /^<@(\d{15,25})>$/;

export const HandledByField = (userId: string | null) => ({ name: NAME, value: userId ? `<@${userId}>` : "Nobody yet", inline: true });

export const ReadHandledBy = (embed: Embed | undefined): string | null => embed?.fields.find(({ name }) => name === NAME)?.value.match(VALUE)?.[1] ?? null;

export const WithHandledBy = (embed: Embed, userId: string | null): EmbedBuilder =>
	EmbedBuilder.from(embed).setFields(...embed.fields.filter(({ name }) => name !== NAME), HandledByField(userId));
