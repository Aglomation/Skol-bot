import type { Guild, GuildMember, Role } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder } from "discord.js";
import { COLORS } from "./embeds.js";

export type ColorOption = {
	roleId: string;
	label: string;
	hex: number;
};

export type ColorChoice = ColorOption | "none";
export type ColorResult = "ok" | "gone" | "missing-permission" | "failed";
export type ColorRoles = { separator: Role; options: ColorOption[] };
type PickerRow = ActionRowBuilder<StringSelectMenuBuilder | ButtonBuilder>;

export const COLOR_SELECT_ID = "colorselect";
export const COLOR_BUTTON_ID = "color";

// a menu holds 25 options, one of them is "Ingen färg"
const MAX_COLORS = 24;

const COLOR_HEADER = /^-{3,}\s*(colou?rs?|färg(er)?)\s*-{3,}$/i;
const SEPARATOR = /^-{3,}[^{}]*-{3,}$/;
const LABEL = /\{(.+?)\}/;

const HexText = (hex: number) => (hex === 0 ? "Ingen färg" : `#${hex.toString(16).padStart(6, "0").toUpperCase()}`);

/**
 * Finds the color roles on the server, the {Name} roles under the Color separator until the next separator
 * @returns null if the server has no color roles
 */
export function GetColorRoles(guild: Guild): ColorRoles | null {
	const roles = [...guild.roles.cache.values()].sort((a, b) => b.position - a.position);
	const start = roles.findIndex((role) => COLOR_HEADER.test(role.name.trim()));
	if (start === -1) return null;

	const options: ColorOption[] = [];
	for (const role of roles.slice(start + 1)) {
		const name = role.name.trim();
		if (SEPARATOR.test(name)) break;

		const label = name.match(LABEL)?.[1].trim();

		// anyone can pick a color, so a role with permissions (or a bot role) would hand those out
		if (!label || role.managed || role.permissions.bitfield !== 0n) continue;
		options.push({ roleId: role.id, label: label.slice(0, 100), hex: role.colors.primaryColor });
	}

	if (options.length === 0) return null;
	if (options.length > MAX_COLORS) console.warn(`There are ${options.length} color roles, only the first ${MAX_COLORS} fit in the menu.`);

	return { separator: roles[start], options: options.slice(0, MAX_COLORS) };
}

export function GetCurrentColor(member: GuildMember, colors: ColorRoles): ColorOption | null {
	return colors.options.find((option) => member.roles.cache.has(option.roleId)) ?? null;
}

export function ParseChoice(key: string, colors: ColorRoles): ColorChoice | null {
	return key === "none" ? "none" : (colors.options.find((option) => option.roleId === key) ?? null);
}

/**
 * Gives the color and takes away their other colors, null removes all of them
 * The separator role goes along with it like the other role groups
 */
export async function SetColor(member: GuildMember, colors: ColorRoles, choice: ColorOption | null): Promise<ColorResult> {
	const roles = member.guild.roles.cache;
	const target = choice ? roles.get(choice.roleId) : undefined;
	if (choice && !target) return "gone";

	const has = (role: Role) => member.roles.cache.has(role.id);

	const add: Role[] = [];
	if (target && !has(target)) add.push(target);
	if (target && !has(colors.separator)) add.push(colors.separator);

	const remove = colors.options
		.map((option) => roles.get(option.roleId))
		.filter((role): role is Role => !!role && has(role) && role.id !== target?.id);
	if (!target && has(colors.separator)) remove.push(colors.separator);

	if ([...add, ...remove].some((role) => !role.editable)) return "missing-permission";

	try {
		if (add.length > 0) await member.roles.add(add);
		if (remove.length > 0) await member.roles.remove(remove);
		return "ok";
	} catch (error) {
		console.error("Could not give the color role:", error);
		return "failed";
	}
}

export function BuildColorPicker(colors: ColorRoles, current: ColorOption | null, preview: ColorChoice | null = null) {
	const shown = preview === "none" ? null : (preview ?? current);
	const shownHex = shown ? (shown.hex === 0xffffff ? 0xfffffe : shown.hex) : null;
	const overview = colors.options.map((option) => `**${option.label}** \`${HexText(option.hex)}\``).join("\n");

	let text = `⬅️ Nuvarande: ${current ? `**${current.label}**` : "ingen"}`;
	if (preview === "none") text = "Ta bort din färg?";
	else if (preview) text = `⬅️ **${preview.label}** \`${HexText(preview.hex)}\``;

	const embed = new EmbedBuilder()
		.setTitle("🎨 Välj din färg")
		.setDescription(`${overview}\n\n${text}`)
		.setColor(shownHex ?? COLORS.sky);

	const selected = preview ?? current;
	const menu = new StringSelectMenuBuilder()
		.setCustomId(COLOR_SELECT_ID)
		.setPlaceholder("Välj en färg")
		.addOptions(
			...colors.options.map((option) => ({
				label: option.label,
				value: option.roleId,
				description: HexText(option.hex),
				default: selected !== null && selected !== "none" && selected.roleId === option.roleId,
			})),
			{ label: "Ingen färg", value: "none", description: "Ta bort din färg", default: selected === "none" },
		);

	// while a color is previewed it can be applied or cancelled, otherwise all colors can be shown
	const buttons =
		preview !== null
			? [
				new ButtonBuilder()
					.setCustomId(`${COLOR_BUTTON_ID}:apply:${preview === "none" ? "none" : preview.roleId}`)
					.setLabel(preview === "none" ? "Ta bort färg" : "Använd")
					.setStyle(preview === "none" ? ButtonStyle.Danger : ButtonStyle.Success)
					.setEmoji(preview === "none" ? "🗑️" : "✅"),
				new ButtonBuilder().setCustomId(`${COLOR_BUTTON_ID}:cancel`).setLabel("Avbryt").setStyle(ButtonStyle.Secondary).setEmoji("✖️"),
			]
			: [new ButtonBuilder().setCustomId(`${COLOR_BUTTON_ID}:preview`).setLabel("Visa alla färger").setStyle(ButtonStyle.Primary).setEmoji("🔍")];

	const rows: PickerRow[] = [
		new ActionRowBuilder<StringSelectMenuBuilder | ButtonBuilder>().addComponents(menu),
		new ActionRowBuilder<StringSelectMenuBuilder | ButtonBuilder>().addComponents(...buttons),
	];

	return { embeds: [embed], components: rows };
}

export function BuildColorDone(color: ColorOption | null) {
	const embed = new EmbedBuilder()
		.setColor(color && color.hex !== 0 ? color.hex : COLORS.sky)
		.setDescription(color ? `🎨 Din färg är nu **${color.label}**.` : "🗑️ Din färg är borttagen.");

	return { embeds: [embed], components: [] };
}
