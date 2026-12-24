import type { SlashCommandSubcommandBuilder } from "discord.js";
import { AttachmentBuilder, EmbedBuilder, MessageFlags } from "discord.js";
import { Deadlines } from "../../../features/deadlines.js";
import { GetGiveaways } from "../../../features/giveaway.js";
import { GetInvites } from "../../../features/invites.js";
import { GetSessions } from "../../../features/lfg.js";
import { GetUserPolls } from "../../../features/poll.js";
import { GetListenerData } from "../../../features/radio/listeners.js";
import { Reminders } from "../../../features/reminders.js";
import { GetUserStarboard } from "../../../features/starboard.js";
import { COLORS, Fail, Info } from "../../../utils/embeds.js";
import { GetProfileStrict } from "../../../utils/profileManager.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("mydata")
        .setDescription("View your saved data");

const MAX_INLINE_LENGTH = 1800;

const NOT_INCLUDED = "\n-# Not in here: notes written by the staff, tickets and the staff's log channels. Open a ticket if you want a copy of those.";

function RoleInSession(session: { hostId: string; going: string[]; maybe: string[] }, userId: string): string {
    if (session.hostId === userId) return "host";
    if (session.going.includes(userId)) return "going";
    if (session.maybe.includes(userId)) return "maybe";
    return "waitlist";
}

function HideStaffNotes(profile: UserProfile) {
    return {
        ...profile,
        moderation: profile.moderation.map((action) =>
            action.type === "note" ? { type: action.type, at: action.at, reason: "<hidden>", by: "<hidden>" } : action,
        ),
    };
}

const IsEmpty = (value: unknown): boolean => value === null || (Array.isArray(value) && value.length === 0);

async function CollectMemberData(guildId: string, userId: string) {
    const profile = await GetProfileStrict(userId, guildId);

    const sessions = (await GetSessions(guildId)).filter((session) => [session.hostId, ...session.going, ...session.maybe, ...session.waitlist].includes(userId));
    const giveaways = await GetGiveaways(guildId);
    const { invitedBy, invited } = await GetInvites(guildId, userId);

    const data = {
        lfgSessions: sessions.map((session) => ({ game: session.game, startsAt: session.startsAt, status: session.status, as: RoleInSession(session, userId) })),
        giveawaysWon: giveaways.filter(({ winnerIds }) => winnerIds.includes(userId)).map(({ prize, endedAt }) => ({ prize, endedAt })),
        giveawaysEntered: giveaways.filter(({ entrants }) => entrants.includes(userId)).map(({ prize, endsAt }) => ({ prize, endsAt })),
        reminders: (await Reminders.Of(guildId, userId)).map(({ text, dueAt }) => ({ text, dueAt })),
        deadlines: (await Deadlines.Of(guildId, userId)).map(({ text, dueAt }) => ({ text, dueAt })),
        radio: await GetListenerData(guildId, userId),
        starboard: await GetUserStarboard(guildId, userId),
        polls: await GetUserPolls(guildId, userId),
        // who they invited is other people's data, so they are only counted
        invites: invitedBy || invited.length > 0 ? { invitedBy, peopleYouInvited: invited.length } : null,
    };

    if (!profile && Object.values(data).every(IsEmpty)) return null;
    return { ...(profile ? HideStaffNotes(profile) : {}), ...data };
}

export default async function command(interaction: GuildCommandInteraction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const data = await CollectMemberData(interaction.guildId, interaction.user.id).catch(() => undefined);
    if (data === undefined) {
        await interaction.editReply(Fail("Couldn't read your data right now, try again in a moment."));
        return;
    }
    if (!data) {
        await interaction.editReply(Info("I have no data saved about you."));
        return;
    }

    const json = JSON.stringify(data, null, 2);
    if (json.length > MAX_INLINE_LENGTH) {
        await interaction.editReply({
            ...Info(`Your data is too long for a message, so it's in the file.${NOT_INCLUDED}`, "Your data"),
            files: [new AttachmentBuilder(Buffer.from(json), { name: "mydata.json" })],
        });
        return;
    }

    const embed = new EmbedBuilder()
        .setTitle("Your data")
        .setColor(COLORS.info)
        .setDescription(`\`\`\`json\n${json}\n\`\`\`${NOT_INCLUDED}`);
    await interaction.editReply({ content: "", embeds: [embed] });
}
