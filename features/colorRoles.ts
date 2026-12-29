import type { Client, Guild, GuildMember, Role } from "discord.js";
import { ButtonBuilder, ButtonStyle, ContainerBuilder, MessageFlags, SectionBuilder, TextDisplayBuilder } from "discord.js";
import { Chunk } from "../utils/arrays.js";
import { InOrder } from "../utils/async.js";
import { CirclePng } from "../utils/circlePng.js";
import { PageButtons, Row } from "../utils/components.js";
import { ChangeRoles } from "../utils/memberUtils.js";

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

const LoadInOrder = InOrder();

// the bot's own emojis, made the first time a color is shown
const LoadDots = ({ application }: Client<true>, options: ColorOption[]): Promise<string[]> =>
	LoadInOrder("dots", async () => {
		const saved = await application.emojis.fetch();
		const dots: string[] = [];
		for (const { hex } of options) {
			const name = `color_${hex.toString(16).padStart(6, "0")}`;
			const dot = saved.find((emoji) => emoji.name === name) ?? (await application.emojis.create({ attachment: CirclePng(hex), name }));
			saved.set(dot.id, dot);
			dots.push(dot.toString());
		}
		return dots;
	});

export async function BuildColorPage(guild: Guild, page: number) {
	const pages = Chunk(GetColorRoles(guild).options, COLORS_PER_PAGE);
	const options = pages[page - 1];
	const dots = await LoadDots(guild.client, options);
	const lines = options.map(({ roleId, label }, index) =>
		new SectionBuilder()
			.addTextDisplayComponents(new TextDisplayBuilder().setContent(`${dots[index]} **${label}**`))
			.setButtonAccessory(ColorButton(roleId, "Välj")),
	);

	return {
		flags: MessageFlags.IsComponentsV2 as const,
		components: [
			new ContainerBuilder().addSectionComponents(lines),
			PageButtons(COLOR_PAGE_BUTTON_ID, page, pages.length),
			Row(ColorButton(NO_COLOR, "Ta bort färg", ButtonStyle.Danger)),
		],
	};
}
