import type { Client, Guild, GuildMember, Role } from "discord.js";
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from "discord.js";
import { Chunk } from "../utils/arrays.js";
import { BotEmoji } from "../utils/botEmojis.js";
import { LayoutMessage, PageButtons, Row, TextWithButton } from "../utils/components.js";
import { ChangeRoles } from "../utils/memberUtils.js";
import { DrawPng, PNG_SIZE } from "../utils/png.js";

type ColorOption = {
	roleId: string;
	label: string;
	hex: number;
};

type ColorRoles = { separator: Role; options: ColorOption[] };

export const COLOR_BUTTON_ID = "color";
export const COLOR_PAGE_BUTTON_ID = "colorpage";
export const NO_COLOR = "none";

// discord allows 40 parts in a message, a color is 3 of them
const COLORS_PER_PAGE = 10;

// the color roles are named like "{Röd}" and sit between "--- Colors ---" and the next "--- ... ---" in the role list
const COLOR_HEADER = /^-{3,}\s*(colou?rs?|färg(er)?)\s*-{3,}$/i;
const SEPARATOR = /^-{3,}[^{}]*-{3,}$/;
const LABEL = /\{(.+?)\}/;

// pure white is shown as a different color by discord
export const EmbedColor = (hex: number) => (hex === 0xffffff ? 0xfffffe : hex);

export function GetColorRoles(guild: Guild): ColorRoles {
	const roles = [...guild.roles.cache.values()].sort((a, b) => b.position - a.position);
	const start = roles.findIndex((role) => COLOR_HEADER.test(role.name.trim()));

	const options: ColorOption[] = [];
	for (const role of roles.slice(start + 1)) {
		const name = role.name.trim();
		const color = role.colors.primaryColor;
		if (SEPARATOR.test(name)) break;

		const label = name.match(LABEL)?.[1].trim();

		// anyone can pick these, so a role with permissions never counts
		if (!label || role.permissions.bitfield !== 0n) continue;
		options.push({ roleId: role.id, label, hex: color });
	}

	return { separator: roles[start], options };
}

// false if one of the roles is above the bot's own
export async function SetColor(member: GuildMember, colors: ColorRoles, choice: ColorOption | null): Promise<boolean> {
	const add = choice ? [choice.roleId, colors.separator.id] : [];
	const remove = colors.options.map(({ roleId }) => roleId).filter((id) => id !== choice?.roleId);
	if (!choice) remove.push(colors.separator.id);

	const changes = [...add.filter((id) => !member.roles.cache.has(id)), ...remove.filter((id) => member.roles.cache.has(id))];
	if (changes.some((id) => !member.guild.roles.cache.get(id)?.editable)) return false;

	await ChangeRoles(member, { add, remove });
	return true;
}

const ColorButton = (key: string, label: string, style = ButtonStyle.Secondary) =>
	new ButtonBuilder().setCustomId(`${COLOR_BUTTON_ID}:${key}`).setLabel(label).setStyle(style);

const DotOpacity = (x: number, y: number): number => {
	const center = (PNG_SIZE - 1) / 2;
	return center - Math.hypot(x - center, y - center);
};

const ColorDot = (client: Client<true>, hex: number): Promise<string> =>
	BotEmoji(client, `color_${hex.toString(16).padStart(6, "0")}`, () => DrawPng(hex, DotOpacity));

export async function BuildColorPage(guild: Guild, page: number) {
	const pages = Chunk(GetColorRoles(guild).options, COLORS_PER_PAGE);
	const lines = await Promise.all(
		pages[page - 1].map(async ({ roleId, label, hex }) => TextWithButton(`${await ColorDot(guild.client, hex)} **${label}**`, ColorButton(roleId, "Välj"))),
	);

	return LayoutMessage(
		new ContainerBuilder().addSectionComponents(lines),
		PageButtons(COLOR_PAGE_BUTTON_ID, page, pages.length),
		Row(ColorButton(NO_COLOR, "Ta bort färg", ButtonStyle.Danger)),
	);
}
