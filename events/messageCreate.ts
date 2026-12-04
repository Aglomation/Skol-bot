import type {
    Client,
    GuildTextBasedChannel,
    Message,
} from "discord.js";
import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, Events } from "discord.js";
import { GetServerConfig } from "../utils/configManager.js";
import { IsSchoolEmail } from "../utils/emails.js";
import { COLORS } from "../utils/embeds.js";
import { SendLog, SendToChannel } from "../utils/logChannel.js";
import { AddModAction } from "../utils/moderationManager.js";
import { FindByValue, PROFILE_DUPLICATE, UpdateProfile } from "../utils/profileManager.js";
import { PurgeChannels } from "../utils/purgeMessages.js";
import { CompleteVerification, FORM_URL } from "../utils/verifyFlow.js";

const CONFIG = {
    CHANNELS: {
        PRIVATELOG: "1499149296203993169",
        AUTO_DELETE: "1498834244854878209",
        VERIFYBACKEND: "1498837870876688434",
    },
    WEBHOOKS: {
        VERIFYBACKEND: "1498837897527431188",
    }
};

// the verify code is put at the end, so the form opens with it filled in

export default {
    name: Events.MessageCreate,
    once: false,
    async execute(message: Message, client: Client) {
        if (!message.guild) {
            if (message.author.id !== client.user?.id && !message.author.bot) {
                await HandleDmLogging(message);
            }
            return;
        }

        // comes from the cache so it doesnt hit the database on every message
        const honeypotChannel = await GetServerConfig(message.guild.id, "honeypotChannel") as string | null;
        if (honeypotChannel && message.channel.id === honeypotChannel) {
            await HandleHoneypot(message);
            return;
        }

        switch (message.channel.id) {
            // Might make this a server config option later
            case CONFIG.CHANNELS.AUTO_DELETE:
                await HandleAutoDelete(message);
                break;
            // This only exists on the official server
            case CONFIG.CHANNELS.VERIFYBACKEND:
                await HandleVerification(message);
                break;
        }
    },
};

// anyone in a server with the bot can dm it, this stops one person from flooding the log channel
const DM_LIMIT = 5;
const DM_WINDOW_MS = 60 * 1000;
const recentDms = new Map<string, number[]>();

function IsDmFlooding(userId: string): boolean {
    const now = Date.now();
    for (const [id, times] of recentDms) {
        if (times.every((time) => now - time >= DM_WINDOW_MS)) recentDms.delete(id);
    }

    const times = (recentDms.get(userId) ?? []).filter((time) => now - time < DM_WINDOW_MS);
    times.push(now);
    recentDms.set(userId, times);
    return times.length > DM_LIMIT;
}

async function HandleDmLogging(message: Message) {
    if (IsDmFlooding(message.author.id)) return;

    // dms only goes to the private log channel, by its id (SendLog wants a server)
    const text = `DM received from ${message.author.username} (${message.author.id}):\n${message.content}`;
    let logged = await SendToChannel(
        message.client,
        CONFIG.CHANNELS.PRIVATELOG,
        text,
        message.attachments.map((a) => new AttachmentBuilder(a.url, { name: a.name ?? "attachment" })),
    );

    // a file that is too big for the bot to upload fails the whole message, then the text goes with links instead
    if (!logged && message.attachments.size > 0) {
        const links = message.attachments.map((a) => a.url).join("\n");
        logged = await SendToChannel(message.client, CONFIG.CHANNELS.PRIVATELOG, `${text}\n${links}`);
    }

    // the reaction shows that the staff will see it, so it only goes on when they will
    if (logged) await message.react("📩").catch(() => null);
}

async function HandleAutoDelete(message: Message) {
    if (!message.member?.permissions.has("Administrator")) {
        await message.delete().catch(() => null);
    }
}

const HONEYPOT_WINDOW_MS = 60 * 1000;
const HONEYPOT_MUTE_MS = 3 * 24 * 60 * 60 * 1000;
const honeypotHandled = new Map<string, number>();

// a spam bot sends many messages at once, they are all handled by the first one
function IsHoneypotHandled(key: string): boolean {
    if (Date.now() - (honeypotHandled.get(key) ?? 0) < HONEYPOT_WINDOW_MS) return true;

    for (const [oldKey, time] of honeypotHandled) {
        if (Date.now() - time >= HONEYPOT_WINDOW_MS) honeypotHandled.delete(oldKey);
    }
    honeypotHandled.set(key, Date.now());
    return false;
}

async function HandleHoneypot(message: Message) {
    if (!message.guild) return;
    if (message.author.bot || message.webhookId) return;

    const member = message.member ?? await message.guild.members.fetch(message.author.id).catch(() => null);
    if (member?.permissions.has("Administrator")) return;

    const client = message.client;
    const compromisedUserId = message.author.id;

    if (IsHoneypotHandled(`${message.guild.id}:${compromisedUserId}`)) {
        await message.delete().catch(() => null);
        return;
    }

    await SendLog(client, message.guild.id, `Honeypot triggered by <@${compromisedUserId}>! Wiping messages`);

    const timedOut = await member?.timeout(HONEYPOT_MUTE_MS, "Honeypot triggered").catch(() => null);

    // save it in the moderation history, the bot is the one that did it
    if (timedOut) {
        await AddModAction(compromisedUserId, message.guild.id, {
            type: "mute",
            by: client.user?.id ?? null,
            reason: "Honeypot triggered",
            until: Date.now() + HONEYPOT_MUTE_MS,
        });
    } else {
        await SendLog(client, message.guild.id, `I couldn't time out <@${compromisedUserId}>, their messages are still wiped.`);
    }
    await message.delete().catch(() => null);

    const channels = message.guild.channels.cache
        .filter((c) => c.isTextBased())
        .map((c) => c as GuildTextBasedChannel);
    const results = await PurgeChannels(channels, compromisedUserId);
    const totalDeleted = results.reduce((acc, curr) => acc + curr, 0);

    // +1 for the honeypot message itself, it was deleted above
    await SendLog(client, message.guild.id, `Honeypot wipe complete. Wiped ${totalDeleted + 1} messages from <@${compromisedUserId}>.`);
}

// the form posts "<email>$$<verify code>" here through a webhook
async function HandleVerification(message: Message) {
    // anyone who can type here could fake a verification, only the form webhook counts
    if (message.webhookId !== CONFIG.WEBHOOKS.VERIFYBACKEND) return;
    if (!message.guild) return;
    const client = message.client;

    try {
        const [rawEmail, verify] = message.content.replace(/\s+/g, "").split("$$");

        if (!rawEmail || !verify) {
            await message.reply("Invalid formatting, didn't include two parts split by $$").catch(() => null);
            return;
        }

        const profile = await FindByValue("verifycode", verify);
        if (!profile) {
            await message.reply("Invalid verification code.").catch(() => null);
            return;
        }

        const userId = profile.discordId;
        if (!userId) {
            await message.reply("Verification code found but no ID was tied to it").catch(() => null);
            return;
        }

        if (profile.email) {
            await message.reply(`This user already has an email tied to their account.\n[${profile.email}]`).catch(() => null);
            return;
        }

        // lowercase so Name@lbs.se and name@lbs.se count as the same email
        const email = rawEmail.toLowerCase();

        // checks for valid email while allowing subdomains
        if (!IsSchoolEmail(email)) {
            await SendInvalidEmailNotice(message, userId, email, verify);
            return;
        }

        const saved = await UpdateProfile(userId, profile.serverId, { email });
        if (saved === PROFILE_DUPLICATE) {
            // the email is unique, so another account already uses it, nobody gets verified on it twice
            await message.reply(`This email is already linked to another account.\n[${email}]`).catch(() => null);
            await SendEmailInUseNotice(client, profile.serverId, userId);
            return;
        }
        if (saved !== null) {
            await message.reply("Could not save the email, check the console.").catch(() => null);
            return;
        }

        const guild = client.guilds.cache.get(profile.serverId);
        const member = await guild?.members.fetch(userId).catch(() => null);
        if (!member) {
            await message.reply("The email was saved, but the user isn't in the server so no roles were given.").catch(() => null);
            return;
        }

        // the answers from the verify questions are only kept in memory, they are taken out in here
        const completed = await CompleteVerification(member, email);
        if (!completed) {
            // the message stays so the moderators see it
            await message.reply("The email was saved, but I couldn't give the roles (check that my role is above them). The user can press the verify button again to get them.").catch(() => null);
            return;
        }
        await message.delete().catch(() => null);

    } catch (error) {
        console.error("Error processing verification webhook:", error);
    }
}

async function SendInvalidEmailNotice(message: Message, userId: string, email: string, verifyCode: string) {
    await message.reply(`Sending dm to <@${userId}> about invalid email`).catch(() => null);
    const supportChannel = await GetServerConfig(message.guild?.id || "", "supportChannel") as string | undefined;

    const embed = new EmbedBuilder()
        .setTitle("❌ Ogiltig LBS-mail")
        .setDescription(
            `\`${email}\` slutar inte på **@lbs.se**, byt konto och försök igen.` +
            (supportChannel ? `\n-# Problem? Skapa en ticket i <#${supportChannel}>.` : "")
        )
        .setColor(COLORS.error);

    const button = new ButtonBuilder()
        .setLabel("Försök igen")
        .setEmoji("🔄")
        .setStyle(ButtonStyle.Link)
        .setURL(`${FORM_URL}${verifyCode}`);

    const member = message.guild?.members.cache.get(userId);
    if (member) {
        await member.send({
            embeds: [embed],
            components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button)]
        }).catch(() => null);
    }
}

async function SendEmailInUseNotice(client: Client, serverId: string, userId: string) {
    const guild = client.guilds.cache.get(serverId);
    const supportChannel = await GetServerConfig(serverId, "supportChannel");

    const embed = new EmbedBuilder()
        .setTitle("❌ Mailen används redan")
        .setDescription(
            `Mailen är redan kopplad till ett annat Discord-konto.` +
            (supportChannel ? `\n-# Ditt gamla konto? Skapa en ticket i <#${supportChannel}>.` : "")
        )
        .setColor(COLORS.error);

    const member = await guild?.members.fetch(userId).catch(() => null);
    await member?.send({ embeds: [embed] }).catch(() => null);
}
