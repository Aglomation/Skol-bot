import type { Guild } from "discord.js";

/**
 * Gets the most relevant display name for a user in a guild.
 */
export const GetDisplayName = (
    guild: Guild | null,
    userId: string | undefined,
    maxLength?: number
): string | undefined => {
    if (!guild || !userId) return undefined;
    const member = guild.members.cache.get(userId);

    const name = member?.displayName || member?.user.username;

    if (!name) return undefined;
    return maxLength ? name.slice(0, maxLength) : name;
};

/**
 * Counts members who have a primary role, and optionally filters by secondary roles.
 */
export const GetRoleUserCount = (
    guild: Guild | null,
    primaryRole: string,
    needOneSecondary: boolean = false,
    secondaryRoles?: string[]
): number => {
    if (!guild) return 0;

    const role = guild.roles.cache.get(primaryRole);
    if (!role) return 0;

    // callers cast role ids that can be null to string, so a null can still get here at runtime
    const validSecondaryRoles = (secondaryRoles ?? []).filter((roleId): roleId is string => roleId !== null);
    if (validSecondaryRoles.length === 0) return role.members.size;

    // needOneSecondary: at least one of the secondary roles, otherwise all of them
    return role.members.filter((member) => {
        const hasRole = (roleId: string) => member.roles.cache.has(roleId);
        return needOneSecondary ? validSecondaryRoles.some(hasRole) : validSecondaryRoles.every(hasRole);
    }).size;
};