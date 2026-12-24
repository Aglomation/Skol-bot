import type { MessageActionRowComponentBuilder } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import { Chunk } from "./arrays.js";

const BUTTONS_PER_ROW = 5;

export const Row = <T extends MessageActionRowComponentBuilder>(...components: T[]): ActionRowBuilder<T> => new ActionRowBuilder<T>().addComponents(components);

export const ButtonRows = (buttons: ButtonBuilder[]): ActionRowBuilder<ButtonBuilder>[] => Chunk(buttons, BUTTONS_PER_ROW).map((row) => Row(...row));

// only the number in the id is read, "first" and "last" keep the ids unique
export function PageButtons(customId: string, page: number, pageCount: number): ActionRowBuilder<ButtonBuilder> {
	const Button = (emoji: string, target: string | number, style: ButtonStyle, disabled: boolean) =>
		new ButtonBuilder().setEmoji(emoji).setStyle(style).setCustomId(`${customId}:${target}`).setDisabled(disabled);
	const onFirstPage = page <= 1;
	const onLastPage = page >= pageCount;

	return Row(
		Button("⏮️", "1first", ButtonStyle.Secondary, onFirstPage),
		Button("◀️", page - 1, ButtonStyle.Primary, onFirstPage),
		Button("▶️", page + 1, ButtonStyle.Primary, onLastPage),
		Button("⏭️", `${pageCount}last`, ButtonStyle.Secondary, onLastPage),
	);
}

export const PageFromId = (customId: string): number => Number.parseInt(customId.split(":")[1], 10);
