import type { ActionRowBuilder, Role } from "discord.js";
import { ButtonBuilder, ButtonStyle, PermissionFlagsBits } from "discord.js";
import { ButtonRows } from "../utils/components.js";
import { GetFullServerConfig } from "../utils/configManager.js";
import { Cut } from "../utils/format.js";

export const ROLE_BUTTON_ID = "rolepick";
const ONE_ONLY = "one";
export const MAX_PANEL_ROLES = 25;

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

export async function SelfRoleProblem(role: Role): Promise<Problem | null> {
	if (role.id === role.guild.id) return "is everyone already";
	if (role.managed) return "belongs to a bot or integration";
	if (role.permissions.any(STAFF_PERMISSIONS)) return "has staff permissions";

	const config = await GetFullServerConfig(role.guild.id);
	const given = [config?.verifiedRoleId, config?.teacherRoleId, config?.modRoleId, config?.adminRoleId, config?.birthdayRoleId];
	if (given.includes(role.id)) return "is given out by the bot or staff";

	if (!role.editable) return "is above my highest role, or I'm missing Manage Roles";
	return null;
}

export type PanelRole = { role: Role; emoji?: string };

export function RolePanelRows(roles: PanelRole[], oneOnly: boolean): ActionRowBuilder<ButtonBuilder>[] {
	const buttons = roles.map(({ role, emoji = role.unicodeEmoji }) => {
		const button = new ButtonBuilder()
			.setCustomId([ROLE_BUTTON_ID, role.id, ...(oneOnly ? [ONE_ONLY] : [])].join(":"))
			.setLabel(Cut(role.name, 80))
			.setStyle(ButtonStyle.Secondary);
		if (emoji) button.setEmoji(emoji);
		return button;
	});

	return ButtonRows(buttons);
}

export function ReadRoleButton(customId: string): { roleId: string; oneOnly: boolean } | null {
	const [prefix, roleId, mode] = customId.split(":");
	return prefix === ROLE_BUTTON_ID && roleId ? { roleId, oneOnly: mode === ONE_ONLY } : null;
}
