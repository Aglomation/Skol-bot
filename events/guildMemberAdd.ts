import type { Client, GuildMember, TextChannel } from "discord.js";
import { EmbedBuilder, Events, PermissionFlagsBits } from "discord.js";
import { RecordInvite } from "../features/invites.js";
import { LogJoin } from "../features/serverLog.js";
import { GetServerConfig } from "../utils/configManager.js";
import { COLORS } from "../utils/embeds.js";
import { SafeError } from "../utils/errorText.js";
import { SendLog } from "../utils/logChannel.js";
import { GetActiveBan, GetActiveMute, TimeoutLength } from "../utils/moderationManager.js";
import { GetProfileStrict } from "../utils/profileManager.js";

export default {
    name: Events.GuildMemberAdd,
    once: false,
    async execute(member: GuildMember, client: Client) {
        // a failure here mustn't stop the ban check
        const invite = await RecordInvite(member).catch((error) => {
            console.error("Could not record the invite:", SafeError(error));
            return null;
        });
        await LogJoin(member, invite);

        const profile = await loadProfile(member, client);

        // Check if the user is banned
        const isBanned = await handleBanCheck(member, profile);
        if (isBanned) return;

        // A timeout is gone when they leave, so a mute that is still going is put back
        await handleMuteCheck(member, profile);

        // If they aren't banned, send the welcome message
        await sendWelcomeMessage(member, client);
    },
};

// The ban list is checked with this, so a database that is down for a moment must not let a banned user in without anyone knowing
// It tries a few times, and if it still fails the moderators are told so they can check by hand
async function loadProfile(member: GuildMember, client: Client): Promise<UserProfile | null> {
    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            return await GetProfileStrict(member.id, member.guild.id);
        } catch (err) {
            console.error(`Could not check the ban list for ${member.id} (attempt ${attempt}):`, SafeError(err));
            if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
        }
    }

    await SendLog(client, member.guild.id, `I couldn't check the ban list for <@${member.id}> because the database didn't answer, please check them by hand.`);
    return null;
}

async function handleBanCheck(member: GuildMember, profile: UserProfile | null): Promise<boolean> {
    // If there's no active ban (or profile), the user isn't banned
    if (!GetActiveBan(profile)) return false;

    try {
        await member.kick("User is banned");
        console.log(`Kicked ${member.user.tag} (ban list active)`);
        await SendLog(member.client, member.guild.id, `<@${member.id}> is on the ban list and was kicked.`);
    } catch (err) {
        console.log(`Failed to kick ${member.user.tag}:`, err);
        await SendLog(member.client, member.guild.id, `<@${member.id}> is on the ban list but I couldn't kick them, please do it by hand.`);
    }

    return true; // User is banned
}

async function handleMuteCheck(member: GuildMember, profile: UserProfile | null) {
    const mute = GetActiveMute(profile);
    if (!mute) return;

    try {
        await member.timeout(TimeoutLength(mute.action.until), "Mute is still active, they left and joined again");
        await SendLog(member.client, member.guild.id, `<@${member.id}> joined while muted (case #${mute.number}), the mute was put back.`);
    } catch (err) {
        console.error(`Failed to put the mute back on ${member.user.tag}:`, SafeError(err));
        await SendLog(member.client, member.guild.id, `<@${member.id}> joined while muted (case #${mute.number}) but I couldn't put the mute back, please do it by hand.`);
    }
}

async function sendWelcomeMessage(member: GuildMember, client: Client) {
    // a bot that is added doesn't need a welcome
    if (member.user.bot) return;

    const channel = client.channels.cache
        .get(await GetServerConfig(member.guild.id, "welcomeChannel") as string) as TextChannel | null;

    if (!client?.user || !channel?.permissionsFor(client.user)?.has(PermissionFlagsBits.SendMessages)) return;

    // discord's own count, the cache only has the members the bot has seen since it started
    // the bots are taken out, they are almost always in the cache
    const botCount = member.guild.members.cache.filter((guildMember) => guildMember.user.bot).size;
    const humanMemberCount = Math.max(member.guild.memberCount - botCount, 1);

    const embed = new EmbedBuilder()
        .setTitle("👋 Välkommen")
        .setDescription(`<id:customize> för en egen färg\n<id:browse> för dolda kanaler`)
        .setColor(COLORS.neutral)
        .setThumbnail(member.user.displayAvatarURL({ forceStatic: false }))
        .setFooter({
            text: `${humanMemberCount} medlemmar ・ ${new Date().toLocaleString("sv-SE", { timeZone: "Europe/Stockholm" })}`,
        });

    await channel
        .send({
            content: `Välkommen ${member} till ${member.guild.name}!`,
            embeds: [embed],
        })
        .catch((error) => console.error("Could not send the welcome message:", SafeError(error)));
}
