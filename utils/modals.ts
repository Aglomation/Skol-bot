import type { CommandInteraction, MessageComponentInteraction, ModalBuilder, ModalSubmitInteraction, TextInputStyle } from "discord.js";
import { TextInputBuilder } from "discord.js";
import { MINUTE_MS } from "./duration.js";

const MODAL_TIMEOUT_MS = 15 * MINUTE_MS;

type TextInputOptions = { maxLength: number; value?: string | null; placeholder?: string; required?: boolean };

export function TextInput(customId: string, style: TextInputStyle, { maxLength, value, placeholder, required = false }: TextInputOptions): TextInputBuilder {
	const input = new TextInputBuilder().setCustomId(customId).setStyle(style).setMaxLength(maxLength).setRequired(required);
	if (value) input.setValue(value);
	if (placeholder) input.setPlaceholder(placeholder);
	return input;
}

/** A form has to be the first answer, so the interaction can't be deferred before */
export async function AskWithModal(interaction: CommandInteraction | MessageComponentInteraction, modal: ModalBuilder): Promise<ModalSubmitInteraction | null> {
	const customId = `modal:${interaction.id}`;
	await interaction.showModal(modal.setCustomId(customId));
	return interaction.awaitModalSubmit({ time: MODAL_TIMEOUT_MS, filter: (submitted) => submitted.customId === customId }).catch(() => null);
}
