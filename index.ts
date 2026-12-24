import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Collection as DiscordCollection } from "discord.js";
import { Client, Collection, GatewayIntentBits, Partials, REST, Routes } from "discord.js";
import { sql } from "drizzle-orm";
import { AddMissingColumns } from "./db/addMissingColumns.js";
import { db } from "./db/client.js";
import { serverConfigTable } from "./db/schema.js";
import { MarkStopped } from "./features/startup.js";
import { Attempt, SafeError } from "./utils/errorText.js";
import { FlushStores } from "./utils/jsonStore.js";
import { RecordTaskRun, RegisterTask } from "./utils/taskStatus.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const { TOKEN: token, CLIENT_ID: clientId } = process.env as Record<string, string>;

const client = new Client({
	intents: [
		GatewayIntentBits.Guilds,
		GatewayIntentBits.GuildMessages,
		GatewayIntentBits.MessageContent,
		GatewayIntentBits.DirectMessages,
		GatewayIntentBits.GuildVoiceStates,
		GatewayIntentBits.GuildMembers,
		GatewayIntentBits.GuildModeration,
		GatewayIntentBits.GuildInvites,
		GatewayIntentBits.GuildMessageReactions,
	],
	// without these DMs never arrive, nor edits of and reactions on messages from before the bot started
	partials: [Partials.Channel, Partials.Message, Partials.Reaction, Partials.User],
	// a message has to name who it pings in its own allowedMentions, so nothing a member writes can ping
	allowedMentions: { parse: [] },
});

client.commands = new Collection();
client.contextMenus = new Collection();
client.buttons = new Collection();
client.selectMenus = new Collection();

async function ImportFolder<T>(...folder: string[]): Promise<{ file: string; module: T }[]> {
	const folderPath = path.join(__dirname, ...folder);
	const imported = [];

	for (const file of fs.readdirSync(folderPath)) {
		const { default: module } = await import(pathToFileURL(path.join(folderPath, file)).href);
		imported.push({ file, module: module as T });
	}

	return imported;
}

async function RegisterAssets<T>(collection: DiscordCollection<string, T>, folder: string, keyOf: (asset: T) => string) {
	for (const { module } of await ImportFolder<T>("assets", folder)) {
		collection.set(keyOf(module), module);
	}
}

async function LoadEvents() {
	for (const { module: event } of await ImportFolder<{ name: string; execute: (...args: unknown[]) => unknown }>("events")) {
		client.on(event.name, async (...args: unknown[]) => {
			try {
				await event.execute(...args, client);
			} catch (error) {
				console.error(`[Error] Executing event ${event.name}:`, SafeError(error));
			}
		});
	}
}

async function LoadCommands() {
	const commandsPath = path.join(__dirname, "assets", "commands");

	for (const entry of fs.readdirSync(commandsPath)) {
		const entryPath = path.join(commandsPath, entry);
		const commandFile = fs.statSync(entryPath).isDirectory() ? path.join(entryPath, `main${path.extname(import.meta.url)}`) : entryPath;
		const { default: command } = await import(pathToFileURL(commandFile).href);
		client.commands.set(command.data.name, command);
	}
}

async function DeployCommands() {
	const commandsData = [...client.commands.values(), ...client.contextMenus.values()].map(({ data }) => data.toJSON());
	const rest = new REST({ version: "10" }).setToken(token);

	try {
		await rest.put(Routes.applicationCommands(clientId), { body: commandsData });
		console.log("Successfully reloaded application (/) commands.");
	} catch (error) {
		console.error("Error deploying commands:", error);
	}
}

// a timer can fire a little early, at midnight that would still be the day before
const TIMER_MARGIN_MS = 1000;

function ScheduleDaily(clockTime: string, run: () => Promise<void>) {
	const [hours, minutes] = clockTime.split(":").map(Number);

	// worked out again after every run, so it stays on the clock time when the clocks change
	const scheduleNext = () => {
		const now = new Date();
		const nextRun = new Date();
		nextRun.setHours(hours, minutes, 0, 0);

		if (nextRun.getTime() <= now.getTime() + TIMER_MARGIN_MS) nextRun.setDate(nextRun.getDate() + 1);

		setTimeout(async () => {
			await run();
			scheduleNext();
		}, nextRun.getTime() - now.getTime() + TIMER_MARGIN_MS);
	};

	scheduleNext();
}

async function StartRepeatingTasks() {
	for (const { file, module: task } of await ImportFolder<Repeating>("assets", "repeating")) {
		const name = file.replace(/\.(ts|js)$/, "");
		RegisterTask(name);

		let running = false;
		const run = async () => {
			if (running) return;
			running = true;
			try {
				await task.execute(client);
				RecordTaskRun(name);
			} catch (error) {
				console.error(`[Error] Repeating task ${file}:`, SafeError(error));
				RecordTaskRun(name, SafeError(error));
			} finally {
				running = false;
			}
		};

		const { clockTime, time, immediate } = task.data;
		if (clockTime) ScheduleDaily(clockTime, run);
		if (time) setInterval(run, time);
		// not awaited, one slow task (like reading every lbs.se page) mustn't hold back the others
		if (immediate) void run();
	}
}

async function startBot() {
	const [servers] = await db.select({ count: sql<number>`count(*)` }).from(serverConfigTable);
	console.log(`Database connected, ${servers.count} configured server(s).`);
	await Attempt("add the missing database columns", AddMissingColumns());

	await LoadEvents();
	await LoadCommands();
	await RegisterAssets(client.contextMenus, "contextmenus", (contextMenu) => contextMenu.data.name);
	await RegisterAssets(client.buttons, "buttons", (button) => button.data.customId);
	await RegisterAssets(client.selectMenus, "selectmenus", (selectMenu) => selectMenu.data.customId);
	await DeployCommands();

	// last, so every handler is in place before the first event arrives
	await client.login(token);
}

client.once("clientReady", StartRepeatingTasks);

client.on("error", (error) => console.error("[Error] Discord client:", error));
process.on("unhandledRejection", (reason) => console.error("[Error] Unhandled rejection:", SafeError(reason)));

async function Shutdown(signal: string) {
	console.log(`${signal}: saving and stopping.`);

	await Promise.all([FlushStores(), MarkStopped()]);
	await client.destroy().catch(() => null);
	process.exit(0);
}
process.once("SIGTERM", Shutdown);
process.once("SIGINT", Shutdown);

startBot().catch(console.error);
