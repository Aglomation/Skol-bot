import type { Client, EmbedAuthorOptions, Guild, GuildMember, User } from "discord.js";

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

export async function ChangeRoles(member: GuildMember, { add = [], remove = [] }: { add?: string[]; remove?: string[] }): Promise<void> {
    // the cache is behind right after a change, and roles.set replaces the whole list
    const current = await member.fetch(true);
    const roles = new Set(current.roles.cache.keys());
    for (const id of remove) roles.delete(id);
    for (const id of add) roles.add(id);
    roles.delete(member.guild.id);

    const before = current.roles.cache;
    if (roles.size === before.size - 1 && [...roles].every((id) => before.has(id))) return;
    await current.roles.set([...roles]);
}

export async function FetchMembers(guild: Guild, userIds: string[]): Promise<GuildMember[]> {
    const members = await Promise.all(userIds.map((id) => guild.members.fetch(id).catch(() => null)));
    return members.filter((member) => member !== null);
}

export async function LoadAllMembers(guild: Guild): Promise<void> {
    if (guild.members.cache.size < guild.memberCount) await guild.members.fetch();
}

export const EmbedAuthor = (person: GuildMember | User): EmbedAuthorOptions => ({ name: person.displayName, iconURL: person.displayAvatarURL() });

export async function FetchEmbedAuthor(client: Client, guildId: string, userId: string): Promise<EmbedAuthorOptions | null> {
    const member = await client.guilds.cache.get(guildId)?.members.fetch(userId).catch(() => null);
    const person = member ?? (await client.users.fetch(userId).catch(() => null));
    return person ? EmbedAuthor(person) : null;
}
