import path from "node:path";
import { Client, GatewayIntentBits } from "discord.js";
import dotenv from "dotenv";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
  ],
});
dotenv.config({ path: path.join(process.cwd(), ".env"), quiet: true });

client.once("ready", async () => {
  try {
    const TARGET_ROLE_ID = "1497140069843079223";
    const EXCLUDE_ROLE_ID = "1498832228145168514";

    const guild = client.guilds.cache.get("1497140069746741338");
    if (!guild) {
      console.error("Guild not found. Make sure the bot is in the guild.");
      return;
    }

    const members = await guild.members.fetch();

    const matchingMembers = members.filter(
    (member) =>
        member.roles.cache.has(TARGET_ROLE_ID) &&
        !member.roles.cache.has(EXCLUDE_ROLE_ID)
    );

    console.log(`Guild: ${guild.name} (${guild.id})`);
    console.log(`Matching Users Count: ${matchingMembers.size}\n`);

    matchingMembers.forEach((member) => {
    console.log(`- ${member.user.tag} <@${member.id}>`);
    });
  } catch (error) {
    console.error("Error fetching members:", error);
  } finally {
    console.log("\nTask complete. Closing client...");
    client.destroy();
    process.exit(0);
  }
});

client.login(process.env.TOKEN);
