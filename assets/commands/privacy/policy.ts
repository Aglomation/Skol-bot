import type {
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
    "Detta är integritetspolicyn för vår oberoende Discord-bot. **Observera: Denna server och bot drivs helt av elever och är INTE officiellt anslutna till, sponsrade av eller kopplade till LBS Kreativa Gymnasiet eller AcadeMedia.** Vi har åtagit oss att skydda dina personuppgifter i enlighet med EU:s dataskyddsförordning (GDPR) och svensk dataskyddslagstiftning.\n\n" +
    "## Vilka vi är & Kontakt\n" +
    "Personuppgiftsansvarig för denna bot är serverns administrationsgrupp. Om du har frågor om dina uppgifter eller vill utöva dina rättigheter, vänligen skapa ett ärende i vår ärendekanal eller kontakta oss via e-post på `me+gdpr@lazyllama.xyz`.\n\n" +
    "## Vad vi sparar & Rättslig grund\n" +
    "**- Discord Användar-ID:** Nödvändigt för att koppla dina uppgifter till ditt konto (**Berättigat intresse**).\n" +
    "**- E-postadress (krävs för fullständig åtkomst):** Samlas in via Google Formulär med en verifieringskod som kopplar formuläret till ditt Discord-konto, för att verifiera din `@lbs.se`-adress och hålla servern till för elever (**Berättigat intresse**). Varje e-postadress kan bara kopplas till ett konto.\n" +
    "**- Födelsedatum (frivilligt):** Sparas baserat på ditt **samtycke**. Du kan dölja året när du sätter det, då sparas och visas varken ditt födelseår eller din ålder. **Observera:** alla på servern kan se ditt födelsedatum via `/birthday`, och boten gratulerar dig offentligt i födelsedagskanalen, med ålder om du sparat året. Du kan ta tillbaka ditt samtycke när som helst med `/birthday clear`.\n" +
    "**- Modereringshistorik:** Varningar, anteckningar, avstängningar och bannlysningar med orsak, tid och ansvarig moderator (**Berättigat intresse**, Art. 6.1 f GDPR). Loggas även i en intern moderatorkanal.\n" +
    "**- Automatisk spärr:** Skriver du i den dolda fällkanalen (som finns för att fånga kapade konton) stängs du av i 3 dagar och dina meddelanden raderas automatiskt. Det sparas i modereringshistoriken och en moderator kan häva det.\n" +
    "**- Spelsessioner (`/lfg`):** Ditt ID sparas i sessionen när du anmäler dig (**Samtycke**), och finns kvar högst 7 dagar efter att den är slut.\n" +
    "**- Giveaways (`/giveaway`):** Om du deltar (knappen) sparas ditt ID (**Samtycke**, tryck igen för att lämna), det sparas även om du vinner, tills giveawayen har varit slut i 7 dagar, så att en ny vinnare kan lottas. Värden och administratörerna kan se vilka som deltar.\n" +
    "**- Direktmeddelanden till boten:** Vidarebefordras med innehåll, bilagor, användarnamn och ID till en privat moderatorkanal (**Berättigat intresse**: support och missbruk). Det personalen skickar till dig via boten loggas.\n" +
    "**- Tickets:** Meddelandena i en ticket sparas som en textfil i den privata moderatorkanalen när ticketen stängs (**Berättigat intresse**: support). Om du betygsätter hjälpen sparas betyget med ditt ID i den privata moderatorkanalen.\n" +
    "Boten sparar annars inte dina meddelanden.\n\n" +
    "## Lagring & Personuppgiftsbiträden\n" +
    "Uppgifterna lagras i vår självhostade PostgreSQL-databas, ingen tredjepart har tillgång till den. Meddelanden och roller lagras av Discord ([integritetspolicy](https://discord.com/privacy)). Roller du väljer vid verifieringen (stad, klass, år, pronomen) syns för alla på servern. Vi använder även [Google Formulär](https://policies.google.com/privacy) för e-postverifieringen. Discord och Google är amerikanska företag, så uppgifter kan föras över till USA med de skyddsmekanismer de anger i sina policyer. Vi säljer **aldrig** dina uppgifter eller delar dem med obehöriga tredje parter.\n\n" +
    "## Lagringstid\n" +
    "**- Discord-ID, e-post och verifieringskod:** Bevaras så länge du är kvar. När du lämnar gäller ditt val i `/privacy options`: standardvalet raderar bara födelsedatumet och behåller e-post och kod, så du slipper verifiera dig igen om du kommer tillbaka. Välj att radera allt för att ta bort även dem. Har du en aktiv avstängning behålls e-posten tills den är slut, så att den inte kringgås med ett nytt konto.\n" +
    "**- Födelsedatum:** Tills du tar bort det (`/birthday clear`), lämnar servern (om du inte valt att behålla allt) eller raderar dina uppgifter.\n" +
    "**- Modereringshistorik:** Bevaras så länge det behövs för reglerna och för att hindra att avstängningar kringgås. Den raderas **inte** av `/privacy deleteme` eller av att välja radera allt, kontakta oss om du vill att den ses över.\n" +
    "**- Spelsessioner:** Sessionerna raderas 7 dagar efter att de är slut.\n" +
    "**- Loggkanaler och tickets:** Meddelanden i de interna kanalerna (loggar, ticket-filer och betyg) och själva ticketkanalerna finns kvar i Discord tills en moderator raderar dem.\n\n" +
    "## Dina Rättigheter & Kontroll (GDPR)\n" +
    "**- `/privacy mydata`:** (Rätt till tillgång) En kopia av uppgifterna boten sparar (databasen och filerna) som en JSON-fil. Moderatorernas anteckningar, tickets, loggkanaler och svaren i Google Formulär finns inte med, kontakta oss om du vill ha dem.\n" +
    "**- `/privacy options`:** Välj vad som händer med dina uppgifter när du lämnar servern.\n" +
    "**- `/privacy deleteme`:** (Rätt att bli bortglömd) Tar bort din verifierade roll och raderar e-post, verifieringskod, födelsedatum, dina anmälningar till spelsessioner och giveaways samt sessioner du är värd för (hela profilen om du saknar modereringshistorik). Du måste verifiera dig igen för åtkomst. Tickets och loggkanaler rensas inte automatiskt, kontakta oss om du vill det.\n" +
    "**- `/birthday clear`:** Tar bort ditt födelsedatum.\n" +
    "**- Övriga rättigheter:** Du kan begära rättelse, begränsning av behandlingen och när som helst återkalla ett samtycke. **Du har rätt att invända mot behandling som grundas på berättigat intresse**, kontakta oss så gör vi en ny bedömning.\n" +
    "Du kan också begära radering genom att kontakta oss på `me+gdpr@lazyllama.xyz` från den e-postadress du vill radera.\n\n" +
    "*Du har rätt att lämna in ett klagomål gällande vår personuppgiftshantering till Integritetsskyddsmyndigheten (IMY).*";

const enPolicy = 
    "This is the privacy policy for our independent Discord bot. **Please note: This server and bot are entirely student-run and are NOT officially affiliated with, endorsed by, or connected to LBS Kreativa Gymnasiet.** We are committed to protecting your personal information in accordance with EU GDPR and Swedish data protection laws.\n\n" +
    "## Who We Are & Contact\n" +
    "The Data Controller for this bot is the Server Administration Team. If you have questions about your data, or wish to exercise your rights, please open a ticket in our ticket channel, or contact us via email at `me+gdpr@lazyllama.xyz`.\n\n" +
    "## What We Store & Legal Basis\n" +
    "**- Discord User ID:** Essential to connect your data to your account (**Legitimate Interests**).\n" +
    "**- Email (required for full access):** Collected via Google Forms with a verification code that links the form to your Discord account, to verify your `@lbs.se` address and keep the server student-only (**Legitimate Interests**). Each email can only be linked to one account.\n" +
    "**- Birthday (voluntary):** Stored based on your **Consent**. You can hide the year when you set it, then neither your birth year nor your age is saved or shown. **Note:** everyone on the server can see your birth date through `/birthday`, and the bot congratulates you publicly in the birthday channel, with your age if you saved the year. You can withdraw your consent at any time with `/birthday clear`.\n" +
    "**- Moderation History:** Warnings, notes, mutes and bans with the reason, time and responsible moderator (**Legitimate Interests**, Art. 6(1)(f)). Also logged in an internal moderator channel.\n" +
    "**- Automatic block:** If you write in the hidden trap channel (it exists to catch hacked accounts) you are timed out for 3 days and your messages are deleted automatically. It is saved in the moderation history and a moderator can lift it.\n" +
    "**- Game sessions (`/lfg`):** Your ID is saved in the session when you sign up (**Consent**), and kept for at most 7 days after it ends.\n" +
    "**- Giveaways (`/giveaway`):** If you enter (the button), your ID is saved (**Consent**, press again to leave), and it is saved if you win as well, until the giveaway has been over for 7 days, so that a new winner can be drawn. The host and the admins can see who entered.\n" +
    "**- Direct messages to the bot:** Forwarded with their content, attachments, username and ID to a private moderator channel (**Legitimate Interests**: support and abuse). What the staff sends you through the bot is logged.\n" +
    "**- Tickets:** The messages in a ticket are saved as a text file in the private moderator channel when the ticket is closed (**Legitimate Interests**: support). If you rate the help the rating is saved with your ID in the private moderator channel.\n" +
    "Otherwise the bot does not store your messages.\n\n" +
    "## Storage & Third-Party Processors\n" +
    "The data is stored in our own self-hosted PostgreSQL database, no third party has access to it. Messages and roles are stored by Discord ([privacy policy](https://discord.com/privacy)). Roles you pick during verification (city, class, year, pronouns) are visible to everyone on the server. We also use [Google Forms](https://policies.google.com/privacy) for the email verification. Discord and Google are US companies, so data can be transferred to the US under the safeguards they state in their policies. We **never** sell your data or share it with unauthorized third parties.\n\n" +
    "## Data Retention\n" +
    "**- Discord ID, email and verification code:** Kept as long as you remain in the server. When you leave, your choice in `/privacy options` applies: the default only deletes your birthday and keeps the email and code, so you don't have to verify again if you return. Choose to delete everything to remove those too. If you have an active ban the email is kept until it ends, so the ban can't be dodged with a new account.\n" +
    "**- Birthday:** Until you remove it (`/birthday clear`), leave the server (unless you chose to keep everything) or delete your data.\n" +
    "**- Moderation History:** Kept as long as necessary to enforce the rules and prevent ban evasion. It is **not** deleted by `/privacy deleteme` or by choosing to delete everything, contact us if you want it reviewed.\n" +
    "**- Game sessions:** Sessions are deleted 7 days after they end.\n" +
    "**- Log channels and tickets:** Messages in the internal channels (logs, ticket files and ratings) and the ticket channels themselves stay in Discord until a moderator deletes them.\n\n" +
    "## Your Rights & Controls (GDPR)\n" +
    "**- `/privacy mydata`:** (Right of Access) A copy of the data the bot stores (the database and the files) as a JSON file. Notes written by the moderators, tickets, log channels and the answers in Google Forms are not included, contact us if you want them.\n" +
    "**- `/privacy options`:** Choose what happens to your data when you leave the server.\n" +
    "**- `/privacy deleteme`:** (Right to be Forgotten) Removes your verified role and deletes your email, verification code, birthday, game session and giveaway sign-ups and sessions you host (the whole profile if you have no moderation history). You have to verify again to regain access. Tickets and log channels are not cleared automatically, contact us if you want that.\n" +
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
                    text: `${isEn ? "Last updated: " : "Senast uppdaterad: "}2026-12-05`,
                },
            }),
        };
    });
}

export default async function command(
    interaction: ChatInputCommandInteraction
) {
    const language = interaction.options.getString("language") || "sv";
    const embeds = getPrivacyPolicyEmbeds(language);

    await interaction.reply({
        embeds,
        flags: MessageFlags.Ephemeral,
    });
}
