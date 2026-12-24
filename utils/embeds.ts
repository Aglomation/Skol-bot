import type { APIEmbedField } from "discord.js";
import { EmbedBuilder } from "discord.js";

export const COLORS = {
	success: 0x2ecc71,
	error: 0xe74c3c,
	warning: 0xf1c40f,
	info: 0x5865f2,
	neutral: 0x2b2d31,
	orange: 0xe67e22,
	grey: 0x95a5a6,
	sky: 0x87ceeb,
} as const;

type NoticeKind = "success" | "error" | "warning" | "info";

const ICONS: Record<NoticeKind, string> = {
	success: "✅",
	error: "❌",
	warning: "⚠️",
	info: "ℹ️",
};

export function Notice(kind: NoticeKind, text: string, title?: string): EmbedBuilder {
	const embed = new EmbedBuilder().setColor(COLORS[kind]);
	if (title) return embed.setTitle(WithIcon(kind, title)).setDescription(text);
	return embed.setDescription(WithIcon(kind, text));
}

const STARTS_WITH_EMOJI = /^\p{Extended_Pictographic}/u;
const WithIcon = (kind: NoticeKind, text: string) => (STARTS_WITH_EMOJI.test(text) ? text : `${ICONS[kind]} ${text}`);

export const InlineFields = (facts: Record<string, string | null | undefined>): APIEmbedField[] =>
	Object.entries(facts).flatMap(([name, value]) => (value ? { name, value, inline: true } : []));

// empty content and components, so editing one into a message takes away its old text and buttons
const NoticeMessage = (kind: NoticeKind) => (text: string, title?: string) => ({ content: "", embeds: [Notice(kind, text, title)], components: [] });

export const Ok = NoticeMessage("success");
export const Fail = NoticeMessage("error");
export const Warn = NoticeMessage("warning");
export const Info = NoticeMessage("info");

export const OkUnless = (problem: Problem | null, done: string) => (problem ? Fail(problem) : Ok(done));
