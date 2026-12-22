import type {
    ButtonInteraction,
    ChatInputCommandInteraction,
    SlashCommandSubcommandBuilder,
} from "discord.js";
import { MessageFlags } from "discord.js";

export const builder = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand
        .setName("policy")
        .setDescription("Läs vår integritetspolicy / Review the privacy policy")
        .setDescriptionLocalization("en-US", "Read our privacy policy")
        .setDescriptionLocalization("sv-SE", "Läs vår integritetspolicy")
        .addStringOption((option) =>
            option
                .setName("language")
                .setDescription("Choose language (Default: Svenska)")
                .setDescriptionLocalization("en-US", "Choose language (Default: Svenska)")
                .setDescriptionLocalization("sv-SE", "Välj språk (Standard: Svenska)")
                .setRequired(false)
                .addChoices(
                    { name: "Svenska", value: "sv" },
                    { name: "English", value: "en" }
                )
        );

/**
 * Splits text into chunks under a maximum character limit,
 * prioritizing double line breaks (\n\n) then single line breaks (\n).
 */
function splitText(text: string, maxLength = 4000): string[] {
    if (text.length <= maxLength) return [text];

    const chunks: string[] = [];
    let currentChunk = "";

    // Split into paragraphs first to avoid cutting sections mid-sentence
    const paragraphs = text.split("\n\n");

    for (const paragraph of paragraphs) {
        if ((`${currentChunk}\n\n${paragraph}`).length <= maxLength) {
            currentChunk = currentChunk ? `${currentChunk}\n\n${paragraph}` : paragraph;
        } else {
            // If current chunk has content, save it
            if (currentChunk) chunks.push(currentChunk);

            // If a single paragraph is longer than maxLength, split by single line breaks (\n)
            if (paragraph.length > maxLength) {
                const lines = paragraph.split("\n");
                currentChunk = "";
                for (const line of lines) {
                    if ((`${currentChunk}\n${line}`).length <= maxLength) {
                        currentChunk = currentChunk ? `${currentChunk}\n${line}` : line;
                    } else {
                        if (currentChunk) chunks.push(currentChunk);
                        currentChunk = line;
                    }
                }
            } else {
                currentChunk = paragraph;
            }
        }
    }

    if (currentChunk) chunks.push(currentChunk);

    return chunks;
}

const svPolicy =
    "Det här är integritetspolicyn för vår Discord-bot. **OBS: Servern och boten drivs helt av elever och har INGET officiellt med LBS Kreativa Gymnasiet eller AcadeMedia att göra.** Vi skyddar din data enligt GDPR och svensk lag.\n\n" +
    "## Vilka vi är & kontakt\n" +
    "Det är serverns admins som ansvarar för datan (personuppgiftsansvarig). Har du frågor om din data eller vill använda dina rättigheter, skapa en ticket i support-kanalen eller maila `me+gdpr@lazyllama.xyz`.\n\n" +
    "## Vad vi sparar & varför\n" +
    "**- Discord-ID:** Behövs för att koppla datan till ditt konto (**Berättigat intresse**).\n" +
    "**- Mail (krävs för full access):** Samlas in via Google Forms med en verify-kod som kopplar formuläret till ditt Discord-konto. Används för att kolla att du har en `@lbs.se`-mail och hålla servern för elever (**Berättigat intresse**). Varje mail kan bara kopplas till ett konto.\n" +
    "**- Födelsedag (frivilligt):** Sparas bara om du vill (**Samtycke**). Du kan dölja året när du sätter den, då sparas och visas varken år eller ålder. **OBS:** alla på servern kan se din födelsedag via `/birthday`, och boten grattar dig i birthday-kanalen (och kan ge dig en födelsedagsroll för dagen), med ålder om du sparat året. Ta bort den när du vill med `/birthday clear`.\n" +
    "**- Modlogg:** Warns, notes, mutes och bans med anledning, tid och vilken mod som gjorde det (**Berättigat intresse**, Art. 6.1 f GDPR). Loggas också i en intern mod-kanal.\n" +
    "**- Auto-timeout:** Skriver du i den dolda honeypot-kanalen (en fälla för hackade konton) får du timeout i 3 dagar och dina meddelanden raderas automatiskt. Det hamnar i modloggen och en mod kan ta bort timeouten.\n" +
    "**- Automod:** Meddelanden kollas automatiskt mot en ordlista. Uppenbart hatiska ord (t.ex. rasistiska och transfobiska slurs) och sexuellt innehåll om barn raderas och ger 1 dags timeout direkt. Annat hat och trakasserier raderas och du får en varning (räknas som andra varningar, 3 på 7 dagar ger 1 dags timeout). Båda sparas i modloggen. Förolämpningar raderas utan varning. Annat som kan vara på skämt ligger kvar men flaggas för staff. Allt detta loggas med innehållet i mod-kanalen (**Berättigat intresse**: moderering). Staff och tickets undantas.\n" +
    "**- Serverlogg:** När någon går med eller lämnar, byter namn, smeknamn, avatar eller roller, går in i, byter eller lämnar en röstkanal, och när ett meddelande redigeras eller raderas (med det gamla innehållet), loggas det i en intern staff-kanal. Ändringar på servern (t.ex. kanaler, roller, inbjudningar, kicks och bans) loggas med vem som gjorde dem (**Berättigat intresse**: moderering).\n" +
    "**- Inbjudningar (`/invite`):** Vems inbjudan du gick med via sparas så länge du är kvar (**Berättigat intresse**: se vem som bjuder in och förebygga missbruk). Alla kan se det med `/invite who` och topplistan `/invite leaderboard`. För de som gick med innan boten började spara det hämtas det en gång från Discord.\n" +
    "**- Spelsessioner (`/lfg`):** Ditt ID sparas i sessionen när du joinar (**Samtycke**), och ligger kvar max 7 dagar efter att den är slut.\n" +
    "**- Giveaways (`/giveaway`):** När du joinar (knappen) sparas ditt ID (**Samtycke**, tryck igen för att lämna). Det sparas också om du vinner, tills giveawayen har varit slut i 7 dagar, så att en ny vinnare kan dras. Hosten och admins kan se vilka som är med.\n" +
    "**- Påminnelser och deadlines (`/remind`, `/deadline`):** Texten och tiden sparas tills påminnelsen skickas, en deadline tills en dag efter den (**Samtycke**).\n" +
    "**- Radio (`/radio`):** Dina favoritstationer och var du slutade i dokumentärer sparas tills du tar bort dem (**Samtycke**).\n" +
    "**- Starboard:** Får ditt meddelande tillräckligt många ⭐ kopieras det till starboard-kanalen. Boten sparar meddelandets ID och att det är ditt tills det tas bort därifrån (**Berättigat intresse**).\n" +
    "**- Omröstningar (`/poll`):** Gör du en omröstning sparas att den är din, och röstar du sparas ditt ID och vad du valde. Alla kan se vem som röstade på vad med `/poll voters` (är resultatet dolt kan bara admins se det innan den är slut). Tryck igen för att ta tillbaka rösten (**Samtycke**). I en anonym omröstning sparas aldrig vad du valde, bara totalen och att du har röstat, så ingen kan se din röst och den går inte att ändra. När omröstningen är slut raderas allt, bara totalen finns kvar i meddelandet.\n" +
    "**- DMs till boten:** Skickas vidare med innehåll, bilagor, användarnamn och ID till en privat staff-kanal (**Berättigat intresse**: support och missbruk). Det staff skickar till dig via boten loggas.\n" +
    "**- Tickets:** Meddelandena i en ticket sparas som en textfil i den privata staff-kanalen när den stängs (**Berättigat intresse**: support). Betygsätter du hjälpen sparas betyget med ditt ID där.\n" +
    "**- Lookups:** När en admin kollar upp din data (`/admin lookup`) måste de skriva en anledning. Den loggas, och oftast får du ett DM om det.\n" +
    "Annars sparar boten inte dina meddelanden.\n\n" +
    "## Var datan ligger\n" +
    "Datan ligger i vår egen self-hostade PostgreSQL-databas, ingen tredje part kommer åt den. Meddelanden och roller lagras av Discord ([privacy policy](https://discord.com/privacy)). Rollerna du väljer när du verifierar dig (stad, klass, år, pronomen) syns för alla på servern. Vi använder också [Google Forms](https://policies.google.com/privacy) för mail-verifieringen. Discord och Google är amerikanska företag, så data kan skickas till USA med de skydd de skriver om i sina policys. Vi säljer **aldrig** din data och delar den inte med obehöriga.\n\n" +
    "## Hur länge vi sparar\n" +
    "**- Discord-ID, mail och verify-kod:** Så länge du är kvar. När du lämnar gäller ditt val i `/privacy options`: standard behåller bara mail och kod, så du slipper verifiera dig igen om du kommer tillbaka, och raderar resten (födelsedag, påminnelser, deadlines, radiofavoriter, starboard-inlägg, röster i omröstningar, anmälningar till spelsessioner och giveaways, sessioner du hostar och vem som bjöd in vem). Välj radera allt om mail och kod också ska bort. Har du en aktiv ban sparas mailen tills den är slut, så att den inte kan kringgås med ett nytt konto.\n" +
    "**- Födelsedag:** Tills du tar bort den (`/birthday clear`), lämnar servern (om du inte valt att behålla allt) eller raderar din data.\n" +
    "**- Modlogg:** Så länge den behövs för reglerna och för att stoppa ban evasion. Den raderas **inte** av `/privacy deleteme` eller av radera allt, kontakta oss om du vill att vi kollar på den.\n" +
    "**- Spelsessioner:** Raderas 7 dagar efter att de är slut.\n" +
    "**- Loggkanaler och tickets:** Meddelanden i de interna kanalerna (loggar, ticket-filer och betyg) och själva ticket-kanalerna ligger kvar i Discord tills en mod raderar dem.\n\n" +
    "## Dina rättigheter (GDPR)\n" +
    "**- `/privacy mydata`:** (Rätt till tillgång) En kopia av datan boten sparar (databasen och filerna) som JSON, en fil om den är lång. Staffs notes, tickets, loggkanaler och svaren i Google Forms är inte med, kontakta oss om du vill ha dem.\n" +
    "**- `/privacy options`:** Välj vad som händer med din data när du lämnar servern.\n" +
    "**- `/privacy deleteme`:** (Rätt att bli bortglömd) Tar bort din verified-roll (och lärarrollen) och raderar mail, verify-kod, födelsedag, påminnelser, deadlines, radiofavoriter, dina inlägg på starboarden, dina röster i omröstningar (i anonyma bara att du röstade, rösten finns kvar i totalen), anmälningar till spelsessioner och giveaways, sessioner du hostar, vem som bjöd in dig och vilka du har bjudit in (hela profilen om du inte har någon modlogg). Du måste verifiera dig igen för att få access. Tickets och loggkanaler rensas inte automatiskt, kontakta oss om du vill det.\n" +
    "**- `/birthday clear`:** Tar bort din födelsedag.\n" +
    "**- Övriga rättigheter:** Du kan be oss rätta din data, begränsa hur vi använder den och ta tillbaka ett samtycke när som helst. **Du har rätt att invända mot det vi gör med berättigat intresse som grund**, kontakta oss så kollar vi på det igen.\n" +
    "Du kan också be om radering genom att maila `me+gdpr@lazyllama.xyz` från mailen du vill radera.\n\n" +
    "*Du har rätt att klaga på hur vi hanterar din data hos Integritetsskyddsmyndigheten (IMY).*";

const enPolicy = 
    "This is the privacy policy for our independent Discord bot. **Please note: This server and bot are entirely student-run and are NOT officially affiliated with, endorsed by, or connected to LBS Kreativa Gymnasiet or AcadeMedia.** We are committed to protecting your personal information in accordance with EU GDPR and Swedish data protection laws.\n\n" +
    "## Who We Are & Contact\n" +
    "The Data Controller for this bot is the Server Administration Team. If you have questions about your data, or wish to exercise your rights, please open a ticket in our ticket channel, or contact us via email at `me+gdpr@lazyllama.xyz`.\n\n" +
    "## What We Store & Legal Basis\n" +
    "**- Discord User ID:** Essential to connect your data to your account (**Legitimate Interests**).\n" +
    "**- Email (required for full access):** Collected via Google Forms with a verification code that links the form to your Discord account, to verify your `@lbs.se` address and keep the server student-only (**Legitimate Interests**). Each email can only be linked to one account.\n" +
    "**- Birthday (voluntary):** Stored based on your **Consent**. You can hide the year when you set it, then neither your birth year nor your age is saved or shown. **Note:** everyone on the server can see your birth date through `/birthday`, and the bot congratulates you publicly in the birthday channel (and can give you a birthday role for the day), with your age if you saved the year. You can withdraw your consent at any time with `/birthday clear`.\n" +
    "**- Moderation History:** Warnings, notes, mutes and bans with the reason, time and responsible moderator (**Legitimate Interests**, Art. 6(1)(f)). Also logged in an internal moderator channel.\n" +
    "**- Automatic block:** If you write in the hidden trap channel (it exists to catch hacked accounts) you are timed out for 3 days and your messages are deleted automatically. It is saved in the moderation history and a moderator can lift it.\n" +
    "**- Automod:** Messages are checked automatically against a word list. Blatant hate speech (such as racist and transphobic slurs) and sexual content about minors are deleted and give a 1 day timeout right away. Other hate and harassment are deleted and you get a warning (counted like other warnings, 3 in 7 days gives a 1 day timeout). Both are saved in the moderation history. Insults are deleted without a warning. Things that may be a joke stay up but are flagged for the staff. All of these are logged with their content in the moderator channel (**Legitimate Interests**: moderation). Staff and tickets are exempt.\n" +
    "**- Server log:** When someone joins or leaves, changes their name, nickname, avatar or roles, joins, switches or leaves a voice channel, and when a message is edited or deleted (with the old content), it is logged in an internal staff channel. Changes to the server (such as channels, roles, invites, kicks and bans) are logged with who made them (**Legitimate Interests**: moderation).\n" +
    "**- Invites (`/invite`):** Whose invite you joined with is saved for as long as you are here (**Legitimate Interests**: seeing who invites people and preventing abuse). Anyone can see it with `/invite who`, and the `/invite leaderboard` counts it. For members who joined before the bot saved this, it is fetched once from Discord.\n" +
    "**- Game sessions (`/lfg`):** Your ID is saved in the session when you sign up (**Consent**), and kept for at most 7 days after it ends.\n" +
    "**- Giveaways (`/giveaway`):** If you enter (the button), your ID is saved (**Consent**, press again to leave), and it is saved if you win as well, until the giveaway has been over for 7 days, so that a new winner can be drawn. The host and the admins can see who entered.\n" +
    "**- Reminders and deadlines (`/remind`, `/deadline`):** The text and time are saved until the reminder is sent, a deadline until a day after it (**Consent**).\n" +
    "**- Radio (`/radio`):** Your favourite stations and where you stopped in documentaries are saved until you remove them (**Consent**).\n" +
    "**- Starboard:** If your message gets enough ⭐ it is copied to the starboard channel. The bot saves the message's ID and that it's yours until it's taken off there (**Legitimate interest**).\n" +
    "**- Polls (`/poll`):** If you make a poll it's saved that it's yours, and when you vote your ID and what you picked are saved. Anyone can see who voted for what with `/poll voters` (if the results are hidden only admins can see it before it ends). Press again to take your vote back (**Consent**). An anonymous poll never saves what you picked, only the totals and that you voted, so nobody can see your vote and it can't be changed. When the poll ends everything is deleted, only the totals are left in the message.\n" +
    "**- Direct messages to the bot:** Forwarded with their content, attachments, username and ID to a private moderator channel (**Legitimate Interests**: support and abuse). What the staff sends you through the bot is logged.\n" +
    "**- Tickets:** The messages in a ticket are saved as a text file in the private moderator channel when the ticket is closed (**Legitimate Interests**: support). If you rate the help the rating is saved with your ID in the private moderator channel.\n" +
    "**- Lookups:** When an admin looks up your data (`/admin lookup`) they have to give a reason. It is logged, and you usually get a DM about it.\n" +
    "Otherwise the bot does not store your messages.\n\n" +
    "## Storage & Third-Party Processors\n" +
    "The data is stored in our own self-hosted PostgreSQL database, no third party has access to it. Messages and roles are stored by Discord ([privacy policy](https://discord.com/privacy)). Roles you pick during verification (city, class, year, pronouns) are visible to everyone on the server. We also use [Google Forms](https://policies.google.com/privacy) for the email verification. Discord and Google are US companies, so data can be transferred to the US under the safeguards they state in their policies. We **never** sell your data or share it with unauthorized third parties.\n\n" +
    "## Data Retention\n" +
    "**- Discord ID, email and verification code:** Kept as long as you remain in the server. When you leave, your choice in `/privacy options` applies: the default only keeps the email and code, so you don't have to verify again if you return, and deletes the rest (birthday, reminders, deadlines, radio favourites, starboard posts, poll votes, game session and giveaway sign-ups, sessions you host and who invited whom). Choose to delete everything to remove the email and code too. If you have an active ban the email is kept until it ends, so the ban can't be dodged with a new account.\n" +
    "**- Birthday:** Until you remove it (`/birthday clear`), leave the server (unless you chose to keep everything) or delete your data.\n" +
    "**- Moderation History:** Kept as long as necessary to enforce the rules and prevent ban evasion. It is **not** deleted by `/privacy deleteme` or by choosing to delete everything, contact us if you want it reviewed.\n" +
    "**- Game sessions:** Sessions are deleted 7 days after they end.\n" +
    "**- Log channels and tickets:** Messages in the internal channels (logs, ticket files and ratings) and the ticket channels themselves stay in Discord until a moderator deletes them.\n\n" +
    "## Your Rights & Controls (GDPR)\n" +
    "**- `/privacy mydata`:** (Right of Access) A copy of the data the bot stores (the database and the files) as JSON, in a file if it is long. Notes written by the moderators, tickets, log channels and the answers in Google Forms are not included, contact us if you want them.\n" +
    "**- `/privacy options`:** Choose what happens to your data when you leave the server.\n" +
    "**- `/privacy deleteme`:** (Right to be Forgotten) Removes your verified role (and the teacher role) and deletes your email, verification code, birthday, reminders, deadlines, radio favourites, your starboard posts, your poll votes (in anonymous ones only that you voted, the vote stays in the totals), game session and giveaway sign-ups, sessions you host, who invited you and who you invited (the whole profile if you have no moderation history). You have to verify again to regain access. Tickets and log channels are not cleared automatically, contact us if you want that.\n" +
    "**- `/birthday clear`:** Removes your birthday.\n" +
    "**- Other rights:** You can ask for correction, restriction of the processing and withdraw a consent at any time. **You have the right to object to processing based on legitimate interests**, contact us and we will assess it again.\n" +
    "You can also request deletion by contacting us at `me+gdpr@lazyllama.xyz` from the email you want to delete.\n\n" +
    "*You have the right to lodge a complaint with the Swedish Authority for Privacy Protection (IMY).*";

    /**
 * Returns an array of formatted privacy policy embed objects.
 * @param language The language code ("sv" or "en"). Defaults to "sv".
 */
export function getPrivacyPolicyEmbeds(language: string = "sv") {
    const isEn = language === "en";
    const rawPolicyText = isEn ? enPolicy : svPolicy;

    // Dynamically split into clean chunks under 4000 characters
    const chunks = splitText(rawPolicyText, 4000);

    return chunks.map((chunk, index) => {
        const titleBase = isEn ? "🔒 Privacy Policy" : "🔒 Integritetspolicy";

        return {
            title: index === 0 ? titleBase : undefined,
            description: chunk,
            color: 0xEED202,
            // Add footer to the last embed only
            ...(index === chunks.length - 1 && {
                footer: {
                    text: `${isEn ? "Last updated: " : "Senast uppdaterad: "}2026-12-22`,
                },
            }),
        };
    });
}

// discord allows 6000 characters over all the embeds of one message, the policy is close to that
const MAX_MESSAGE_LENGTH = 6000;

type PolicyEmbed = ReturnType<typeof getPrivacyPolicyEmbeds>[number];

const EmbedLength = (embed: PolicyEmbed) => (embed.title?.length ?? 0) + embed.description.length + (embed.footer?.text.length ?? 0);

/**
 * Puts the embeds in as many messages as they need, so a longer policy never breaks the command
 */
function GroupIntoMessages(embeds: PolicyEmbed[]): PolicyEmbed[][] {
    const messages: PolicyEmbed[][] = [];
    let length = MAX_MESSAGE_LENGTH;

    for (const embed of embeds) {
        if (length + EmbedLength(embed) > MAX_MESSAGE_LENGTH) {
            messages.push([]);
            length = 0;
        }
        messages[messages.length - 1].push(embed);
        length += EmbedLength(embed);
    }

    return messages;
}

/**
 * Shows the policy only to the person who asked, from /privacy policy or the button on the verify message
 * A deferred interaction gets its reply edited, the rest of the policy comes as follow-ups
 */
export async function SendPrivacyPolicy(interaction: ChatInputCommandInteraction | ButtonInteraction, language: string) {
    const [first, ...rest] = GroupIntoMessages(getPrivacyPolicyEmbeds(language));

    if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: "", embeds: first, components: [] });
    } else {
        await interaction.reply({ embeds: first, flags: MessageFlags.Ephemeral });
    }

    for (const embeds of rest) {
        await interaction.followUp({ embeds, flags: MessageFlags.Ephemeral });
    }
}

export default async function command(
    interaction: ChatInputCommandInteraction
) {
    await SendPrivacyPolicy(interaction, interaction.options.getString("language") || "sv");
}
