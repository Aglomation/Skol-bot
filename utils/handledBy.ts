import type { Embed } from "discord.js";
import { EmbedBuilder } from "discord.js";

const NAME = "Handled by";
const VALUE = /^<@(\d{15,25})>$/;

export const HandledByField = (userId: string | null) => ({ name: NAME, value: userId ? `<@${userId}>` : "Nobody yet", inline: true });

/** null if nobody took it, undefined if the message doesn't have the field */
export function ReadHandledBy(embed: Embed | undefined): string | null | undefined {
	const field = embed?.fields.find(({ name }) => name === NAME);
	return field && (field.value.match(VALUE)?.[1] ?? null);
}

export const WithHandledBy = (embed: Embed, userId: string | null): EmbedBuilder =>
	EmbedBuilder.from(embed).setFields(...embed.fields.filter(({ name }) => name !== NAME), HandledByField(userId));
