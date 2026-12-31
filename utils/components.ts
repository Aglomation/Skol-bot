import type { Component, ContainerBuilder, MessageActionRowComponentBuilder } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, SectionBuilder, TextDisplayBuilder, TextDisplayComponent, ThumbnailBuilder } from "discord.js";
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

export const Text = (content: string): TextDisplayBuilder => new TextDisplayBuilder().setContent(content);

export const TextWithButton = (text: string, button: ButtonBuilder): SectionBuilder => new SectionBuilder().addTextDisplayComponents(Text(text)).setButtonAccessory(button);

// discord.js has no setting for the size yet
const SMALL = { size: 4 };
export const TextWithPicture = (pictureUrl: string, ...texts: string[]): SectionBuilder =>
	new SectionBuilder().addTextDisplayComponents(texts.map(Text)).setThumbnailAccessory(new ThumbnailBuilder({ media: { url: pictureUrl }, ...SMALL }));

/** Empty content and embeds, so it can also replace an older message that had them. It can never go back to an embed after this */
export const LayoutMessage = (...components: (ContainerBuilder | TextDisplayBuilder | ActionRowBuilder<MessageActionRowComponentBuilder>)[]) => ({
	content: "",
	embeds: [],
	flags: MessageFlags.IsComponentsV2 as const,
	components,
});

/** What a layout message says, the text in one is not in content */
export const LayoutTexts = (components: readonly Component[]): string[] =>
	components.flatMap((component) => {
		if (component instanceof TextDisplayComponent) return [component.content];
		return "components" in component ? LayoutTexts(component.components as Component[]) : [];
	});
