import type { Guild, GuildMember, Role } from "discord.js";
import { ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import { Chunk } from "../utils/arrays.js";
import { ButtonRows, Row } from "../utils/components.js";
import { Cut, HexColor } from "../utils/format.js";
import { ChangeRoles } from "../utils/memberUtils.js";

type ColorOption = {
	roleId: string;
	label: string;
	hex: number;
};

type ColorResult = "ok" | "gone" | "missing-permission" | "failed";
type ColorRoles = { separator: Role; options: ColorOption[] };

export const COLOR_BUTTON_ID = "color";
export const NO_COLOR = "none";

const MAX_EMBEDS_PER_MESSAGE = 10;

// the color roles are named like "{Röd}" and sit between "--- Colors ---" and the next "--- ... ---" in the role list
const COLOR_HEADER = /^-{3,}\s*(colou?rs?|färg(er)?)\s*-{3,}$/i;
const SEPARATOR = /^-{3,}[^{}]*-{3,}$/;
const LABEL = /\{(.+?)\}/;

// pure white is shown as a different color by discord
export const EmbedColor = (hex: number) => (hex === 0xffffff ? 0xfffffe : hex);

const HexText = (hex: number) => (hex === 0 ? "Ingen färg" : HexColor(hex));

export function GetColorRoles(guild: Guild): ColorRoles | null {
	const roles = [...guild.roles.cache.values()].sort((a, b) => b.position - a.position);
	const start = roles.findIndex((role) => COLOR_HEADER.test(role.name.trim()));
	if (start === -1) return null;

	const options: ColorOption[] = [];
	for (const role of roles.slice(start + 1)) {
		const name = role.name.trim();
		const color = role.colors.primaryColor;
		if (SEPARATOR.test(name)) break;

		const label = name.match(LABEL)?.[1].trim();

		// anyone can pick these, so a role with permissions never counts
		if (!label || role.managed || role.permissions.bitfield !== 0n) continue;
		options.push({ roleId: role.id, label, hex: color });
	}

	return options.length > 0 ? { separator: roles[start], options } : null;
}

export async function SetColor(member: GuildMember, colors: ColorRoles, choice: ColorOption | null): Promise<ColorResult> {
	const roles = member.guild.roles.cache;
	const target = choice ? roles.get(choice.roleId) : undefined;
	if (choice && !target) return "gone";

	const add = target ? [target, colors.separator] : [];
	const remove = colors.options
		.map((option) => roles.get(option.roleId))
		.filter((role): role is Role => !!role && role.id !== target?.id);
	if (!target) remove.push(colors.separator);

	const changes = [...add.filter((role) => !member.roles.cache.has(role.id)), ...remove.filter((role) => member.roles.cache.has(role.id))];
	if (changes.some((role) => !role.editable)) return "missing-permission";

	try {
		await ChangeRoles(member, { add: add.map((role) => role.id), remove: remove.map((role) => role.id) });
		return "ok";
	} catch (error) {
		console.error("Could not give the color role:", error);
		return "failed";
	}
}

const ColorButton = (key: string, label: string, style = ButtonStyle.Secondary) =>
	new ButtonBuilder().setCustomId(`${COLOR_BUTTON_ID}:${key}`).setLabel(Cut(label, 80)).setStyle(style);

export function BuildColorMessages(options: ColorOption[]) {
	const messages = Chunk(options, MAX_EMBEDS_PER_MESSAGE).map((group) => ({
		embeds: group.map(({ hex, label }) => new EmbedBuilder().setColor(EmbedColor(hex)).setDescription(`**${label}** \`${HexText(hex)}\``)),
		components: ButtonRows(group.map(({ roleId, label }) => ColorButton(roleId, label))),
	}));
	messages.at(-1)?.components.push(Row(ColorButton(NO_COLOR, "Ta bort färg", ButtonStyle.Danger)));
	return messages;
}
