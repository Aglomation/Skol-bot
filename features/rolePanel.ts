import type { Role } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } from "discord.js";
import { GetFullServerConfig } from "../utils/configManager.js";
import { Cut } from "../utils/format.js";

// A message with a button per role, everything is in the button ids so nothing has to be saved

export const ROLE_BUTTON_ID = "rolepick";
const ONE_ONLY = "one";
export const MAX_PANEL_ROLES = 25;

// a role with any of these must never be something people give themselves
const STAFF_PERMISSIONS = [
	PermissionFlagsBits.Administrator,
	PermissionFlagsBits.ManageGuild,
	PermissionFlagsBits.ManageRoles,
	PermissionFlagsBits.ManageChannels,
	PermissionFlagsBits.ManageMessages,
	PermissionFlagsBits.ManageThreads,
	PermissionFlagsBits.ManageWebhooks,
	PermissionFlagsBits.ManageNicknames,
	PermissionFlagsBits.ManageGuildExpressions,
	PermissionFlagsBits.ManageEvents,
	PermissionFlagsBits.KickMembers,
	PermissionFlagsBits.BanMembers,
	PermissionFlagsBits.ModerateMembers,
	PermissionFlagsBits.MuteMembers,
	PermissionFlagsBits.DeafenMembers,
	PermissionFlagsBits.MoveMembers,
	PermissionFlagsBits.MentionEveryone,
	PermissionFlagsBits.ViewAuditLog,
];

/** @returns why people can't pick the role themselves, null if they can */
export async function SelfRoleProblem(role: Role): Promise<string | null> {
	if (role.id === role.guild.id) return "is everyone already";
	if (role.managed) return "belongs to a bot or integration";
	if (role.permissions.any(STAFF_PERMISSIONS)) return "has staff permissions";

	const config = await GetFullServerConfig(role.guild.id);
	const given = [config?.verifiedRoleId, config?.teacherRoleId, config?.modRoleId, config?.adminRoleId, config?.birthdayRoleId];
	if (given.includes(role.id)) return "is given out by the bot or staff";

	if (!role.editable) return "is above my highest role, or I'm missing Manage Roles";
	return null;
}

export function RolePanelRows(roles: Role[], oneOnly: boolean): ActionRowBuilder<ButtonBuilder>[] {
	const buttons = roles.map((role) => {
		const button = new ButtonBuilder()
			.setCustomId([ROLE_BUTTON_ID, role.id, ...(oneOnly ? [ONE_ONLY] : [])].join(":"))
			.setLabel(Cut(role.name, 80))
			.setStyle(ButtonStyle.Secondary);
		if (role.unicodeEmoji) button.setEmoji(role.unicodeEmoji);
		return button;
	});

	return Array.from({ length: Math.ceil(buttons.length / 5) }, (_, row) =>
		new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.slice(row * 5, row * 5 + 5)),
	);
}

export function ReadRoleButton(customId: string): { roleId: string; oneOnly: boolean } | null {
	const [prefix, roleId, mode] = customId.split(":");
	return prefix === ROLE_BUTTON_ID && roleId ? { roleId, oneOnly: mode === ONE_ONLY } : null;
}
