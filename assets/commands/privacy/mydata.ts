import type {
    ChatInputCommandInteraction,
    SlashCommandSubcommandBuilder,
} from "discord.js";

import { AttachmentBuilder, EmbedBuilder, MessageFlags } from "discord.js";
import { GetGiveawaysEnteredBy, GetGiveawaysWonBy } from "../../../features/giveaway.js";
import { GetInvites } from "../../../features/invites.js";
import { GetSessions } from "../../../features/lfg.js";
import { GetListenerData } from "../../../features/radio/listeners.js";
import { GetReminders } from "../../../features/reminders.js";
import { GetDeadlines } from "../../../features/deadlines.js";
import { GetUserPolls } from "../../../features/poll.js";
import { GetUserStarboard } from "../../../features/starboard.js";
import { COLORS, Fail, Info } from "../../../utils/embeds.js";
import { GetProfileStrict } from "../../../utils/profileManager.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("mydata")
        .setDescription("View your saved data");

// discord only allows 2000 characters in a message, so longer data is sent as a file
const MAX_INLINE_LENGTH = 1800;

// what the person can ask an admin for, it is not in the bot's database or files
const NOT_INCLUDED = "\n-# Not in here: notes written by the staff, tickets and the staff's log channels. Open a ticket if you want a copy of those.";

/** How the person is in a game session */
function RoleInSession(session: { hostId: string; going: string[]; maybe: string[] }, userId: string): string {
    if (session.hostId === userId) return "host";
    if (session.going.includes(userId)) return "going";
    if (session.maybe.includes(userId)) return "maybe";
    return "waitlist";
}

/** The profile as the person gets to see it, the notes of the staff are hidden */
function HideStaffNotes(profile: UserProfile) {
    return {
        ...profile,
        moderation: profile.moderation.map((action) =>
            action.type === "note" ? { type: action.type, at: action.at, reason: "<hidden>", by: "<hidden>" } : action,
        ),
    };
}

/**
 * Everything the bot has saved about a person: the profile in the database, and what is in the files (game sessions, giveaways, reminders, radio)
 * @returns null if there is nothing
 */
async function CollectMemberData(guildId: string, userId: string) {
    // throws if the database fails, an outage must not look like "no data"
    const profile = await GetProfileStrict(userId, guildId);

    // the sign-ups for game sessions are not in the database, they are in a file
    const lfgSessions = (await GetSessions(guildId))
        .filter((session) => [session.hostId, ...session.going, ...session.maybe, ...session.waitlist].includes(userId))
        .map((session) => ({
            game: session.game,
            startsAt: session.startsAt,
            status: session.status,
            as: RoleInSession(session, userId),
        }));

    // giveaways that were won are kept in a file for 7 days after they ended
    const giveawaysWon = (await GetGiveawaysWonBy(guildId, userId)).map((giveaway) => ({
        prize: giveaway.prize,
        endedAt: giveaway.endedAt,
    }));

    // giveaways that were entered (the ids are kept in a file until 7 days after they ended)
    const giveawaysEntered = (await GetGiveawaysEnteredBy(guildId, userId)).map((giveaway) => ({
        prize: giveaway.prize,
        endsAt: giveaway.endsAt,
    }));

    // reminders are in a file until they are sent
    const reminders = (await GetReminders(guildId, userId)).map((reminder) => ({
        text: reminder.text,
        dueAt: reminder.dueAt,
    }));

    // deadlines are in a file until a day after they passed
    const deadlines = (await GetDeadlines(guildId, userId)).map((deadline) => ({
        text: deadline.text,
        dueAt: deadline.dueAt,
    }));

    // favourite stations and where you stopped in documentaries
    const radio = await GetListenerData(guildId, userId);

    // which of your messages are on the starboard
    const starboard = await GetUserStarboard(guildId, userId);

    // your votes in running polls (in anonymous ones only that you voted) and the polls you made
    const polls = await GetUserPolls(guildId, userId);

    // who invited you, the others' ids are theirs so your own invites are only counted
    const { invitedBy, invited } = await GetInvites(guildId, userId);

    if (!profile && lfgSessions.length === 0 && giveawaysWon.length === 0 && giveawaysEntered.length === 0 && reminders.length === 0 && deadlines.length === 0 && !radio && starboard.length === 0 && polls.length === 0 && !invitedBy && invited.length === 0) return null;

    return {
        ...(profile ? HideStaffNotes(profile) : {}),
        lfgSessions,
        giveawaysWon,
        giveawaysEntered,
        reminders,
        deadlines,
        radio,
        starboard,
        polls,
        invites: { invitedBy, peopleYouInvited: invited.length },
    };
}

export default async function command(interaction: ChatInputCommandInteraction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const data = await CollectMemberData(interaction.guild?.id as string, interaction.user.id).catch(() => undefined);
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
