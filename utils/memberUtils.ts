import type { Client, EmbedAuthorOptions, Guild, GuildMember, User } from "discord.js";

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

/** A member gives their server name and avatar, a user their account's */
export const EmbedAuthor = (person: GuildMember | User): EmbedAuthorOptions => ({ name: person.displayName, iconURL: person.displayAvatarURL() });

export async function FetchEmbedAuthor(client: Client, guildId: string, userId: string): Promise<EmbedAuthorOptions | null> {
    const member = await client.guilds.cache.get(guildId)?.members.fetch(userId).catch(() => null);
    const person = member ?? (await client.users.fetch(userId).catch(() => null));
    return person ? EmbedAuthor(person) : null;
}
