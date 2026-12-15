import type { Client, EmbedAuthorOptions, Guild } from "discord.js";

/**
 * Gets the most relevant display name for a user in a guild.
 */
export const GetDisplayName = (
    guild: Guild | null,
    userId: string | undefined,
    maxLength?: number
): string | undefined => {
    if (!guild || !userId) return undefined;
    const member = guild?.members.cache.get(userId);

    const name = member?.displayName || member?.user.username;

    if (!name) return undefined;
    return maxLength ? name.slice(0, maxLength) : name;
};

/**
 * Someone's server name and avatar for an embed's author, or their account's if they left the server
 * @returns null if the user can't be found
 */
export async function FetchEmbedAuthor(client: Client, guildId: string, userId: string): Promise<EmbedAuthorOptions | null> {
    const member = await client.guilds.cache.get(guildId)?.members.fetch(userId).catch(() => null);
    const user = member ?? (await client.users.fetch(userId).catch(() => null));
    return user ? { name: user.displayName, iconURL: user.displayAvatarURL() } : null;
}
