import { TextInputBuilder, type TextInputStyle } from "discord.js";

// the time to fill in a form, after that its answer isn't waited for anymore
export const MODAL_TIMEOUT_MS = 15 * 60 * 1000;

/** A text field for a form, not required unless .setRequired(true) is added */
export function TextInput(customId: string, style: TextInputStyle, maxLength: number, value = "", placeholder?: string): TextInputBuilder {
	const input = new TextInputBuilder().setCustomId(customId).setStyle(style).setMaxLength(maxLength).setRequired(false);
	if (value) input.setValue(value);
	if (placeholder) input.setPlaceholder(placeholder);
	return input;
}
