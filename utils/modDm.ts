import type { ActionRowBuilder, BaseMessageOptions, User } from "discord.js";
import { ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import { Succeeded } from "./async.js";
import { Row } from "./components.js";

export const REPLY_TEXT = "Reply here and the staff will see it.";
export const QUESTIONS_FOOTER = `Questions? ${REPLY_TEXT}`;
export const DM_FOOTER = `Think it's a mistake? ${REPLY_TEXT}`;

export function ModDm(
	color: number,
	title: string,
	fields: { name: string; value: string; inline?: boolean }[],
	footer = DM_FOOTER,
): EmbedBuilder {
	return new EmbedBuilder()
		.setColor(color)
		.setTitle(title)
		.addFields(fields.map((field) => ({ ...field, value: field.value.slice(0, 1024) })))
		.setFooter({ text: footer });
}

export const HISTORY_BUTTON_ID = "myhistory";

export const HistoryRow = (guildId: string): ActionRowBuilder<ButtonBuilder> =>
	Row(new ButtonBuilder().setCustomId(`${HISTORY_BUTTON_ID}:${guildId}`).setLabel("See my history").setStyle(ButtonStyle.Secondary));

export async function SendDirectMessage(user: User, embed: EmbedBuilder, components: BaseMessageOptions["components"] = []): Promise<boolean> {
	return Succeeded(user.send({ embeds: [embed], components }));
}
