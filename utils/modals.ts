import type { ChatInputCommandInteraction, MessageComponentInteraction, ModalBuilder, ModalSubmitInteraction } from "discord.js";
import { TextInputBuilder, type TextInputStyle } from "discord.js";

const MODAL_TIMEOUT_MS = 15 * 60 * 1000;

type TextInputOptions = { maxLength: number; value?: string | null; placeholder?: string; required?: boolean };

export function TextInput(customId: string, style: TextInputStyle, { maxLength, value, placeholder, required = false }: TextInputOptions): TextInputBuilder {
	const input = new TextInputBuilder().setCustomId(customId).setStyle(style).setMaxLength(maxLength).setRequired(required);
	if (value) input.setValue(value);
	if (placeholder) input.setPlaceholder(placeholder);
	return input;
}

/**
 * Shows the form and waits for this person's answer. The form has to be the first answer, so the interaction can't be deferred before
 * @returns null if they closed it or took too long
 */
export async function AskWithModal(interaction: ChatInputCommandInteraction | MessageComponentInteraction, modal: ModalBuilder): Promise<ModalSubmitInteraction | null> {
	const customId = `modal:${interaction.id}`;
	await interaction.showModal(modal.setCustomId(customId));
	return interaction.awaitModalSubmit({ time: MODAL_TIMEOUT_MS, filter: (submitted) => submitted.customId === customId }).catch(() => null);
}
