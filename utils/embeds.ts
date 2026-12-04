import { EmbedBuilder } from "discord.js";

// The colors every reply uses, so the same kind of message always looks the same
export const COLORS = {
	success: 0x2ecc71,
	error: 0xe74c3c,
	warning: 0xf1c40f,
	info: 0x5865f2,
	neutral: 0x2b2d31,
	// the verify and color picker embeds
	sky: 0x87ceeb,
} as const;

export type NoticeKind = "success" | "error" | "warning" | "info";

const ICONS: Record<NoticeKind, string> = {
	success: "✅",
	error: "❌",
	warning: "⚠️",
	info: "ℹ️",
};

/**
 * A small embed with an icon and a color, for short answers
 * @param title Optional bold title, the icon goes there instead of in the text
 */
export function Notice(kind: NoticeKind, text: string, title?: string): EmbedBuilder {
	const embed = new EmbedBuilder().setColor(COLORS[kind]);
	if (title) return embed.setTitle(WithIcon(kind, title)).setDescription(text);
	return embed.setDescription(WithIcon(kind, text));
}

// text that starts with its own emoji keeps that one, two icons in a row look messy
const STARTS_WITH_EMOJI = /^\p{Extended_Pictographic}/u;
const WithIcon = (kind: NoticeKind, text: string) => (STARTS_WITH_EMOJI.test(text) ? text : `${ICONS[kind]} ${text}`);

// Ready message bodies, the empty content clears text from an earlier version of the message when it is edited
// Spread them: interaction.editReply(Fail("text")) or interaction.reply({ ...Fail("text"), flags: MessageFlags.Ephemeral })
export const Ok = (text: string, title?: string) => ({ content: "", embeds: [Notice("success", text, title)] });
export const Fail = (text: string, title?: string) => ({ content: "", embeds: [Notice("error", text, title)] });
export const Warn = (text: string, title?: string) => ({ content: "", embeds: [Notice("warning", text, title)] });
export const Info = (text: string, title?: string) => ({ content: "", embeds: [Notice("info", text, title)] });
