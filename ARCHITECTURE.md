for ai slop if you wanna vibe updates ig
# How the bot is put together

Read this first if you want to change something. Nothing is registered by hand: `index.ts` looks in the folders below and picks up every file, so a new command, button or task only needs its file.

## Where things are

| Folder | What goes there |
|---|---|
| `assets/commands/` | Slash commands. A single file is one command, a folder is one command with subcommands (see below) |
| `assets/buttons/`, `selectmenus/` | One file per button or select menu, found by its `customId` |
| `assets/contextmenus/` | The entries of the Apps menu (right click on a message or a member). One file per menu, found by its name |
| `assets/repeating/` | Tasks that run on a timer or at a clock time. The file says when (`data`) and what (`execute`) |
| `events/` | One file per Discord event (a member joins, a message is sent...) |
| `features/` | The logic of one feature that **more than one file uses** (a command and a button, a command and a repeating task...). A big one is a folder (`radio/`, `tickets/`, `verify/`) |
| `utils/` | Small helpers that know nothing about a specific feature: database access, permissions, logging, parsing |
| `db/` | The database tables (`schema.ts`) and the connection |
| `scripts/` | Things you run by hand, not part of the bot |

## Where does new code go?

1. Only one command/button/event/task needs it? **Write it in that file**, above the code that uses it.
2. Several subcommands of the same command need it? `assets/commands/<command>/shared.ts` (like `mod/shared.ts`).
3. A command and a button/event/task need it? `features/<feature>.ts`.
4. Does it have nothing to do with one feature (turn text into a duration, check a permission)? `utils/`.

Don't make a new file for something one file uses. A `features/` file that only one place imports should be moved into that place.

## Adding things

**A command** with no subcommands: a file in `assets/commands/` that default-exports `{ data, execute }` (see `ping.ts`).

**A command with subcommands**: a folder `assets/commands/<name>/` with
- `main.ts`: the command itself. It builds `data` from the subcommands' `builder` and runs `RunSubcommand(import.meta.url, interaction)`
- one file per subcommand that exports `builder` (its options) and a default function (what it does). The file name is the subcommand name
- `shared.ts` for what the subcommands share (this name is never treated as a subcommand)

**A button / select menu**: a file in `assets/buttons/` (`selectmenus/`) with `data: { customId }` and `execute`. Ids with extra info are `name:info:more`, only the part before the first `:` is looked up.

**A context menu**: a file in `assets/contextmenus/` that default-exports `{ data, execute }`, `data` is a `ContextMenuCommandBuilder` (type Message or User, see `giveawayend.ts`). The name is what people see in the Apps menu. A menu has no options, and discord allows 5 message menus and 5 user menus. If the same thing is also a slash command, the menu runs the function of that command.

**A repeating task**: a file in `assets/repeating/` with `data: { time, clockTime, immediate }`, only the ones it needs. `time` is milliseconds between runs, `clockTime` is a daily time like `"03:30"` and `immediate` also runs it when the bot starts. Something that runs in every server uses `ForEachGuild`. A failing task is logged and recorded, it never stops the bot (`/admin status` shows how each one went).

**A server setting**: add it to `SETTINGS` in `assets/commands/config/settings.ts` and to the table in `db/schema.ts`.

## How the code is written

- **A command file reads like a list of steps.** The default function checks the input and calls named functions (`ChangeExistingBan`, `ShowLeaderboard`...), each one doing one thing. If a function needs a comment to say what each part does, those parts are separate functions waiting to be named. Aim for functions you can read without scrolling.
- **No comment unless the code is hard to understand, and then make the code easier first**: a better name, a small function, a named constant. What is left is one short line about something the code can't show, like `// saved before the kick, so they can't rejoin in between`. Never what the next line does or what a function returns.
- **The type says what a function gives back.** `Problem | null` is why it didn't work, or null when it did. `Poll | Problem` is the poll, or why there is none. A helper that takes the interaction and gives null or false (`StartModRequest`, `GetUsableChannel`, `CheckVerified`...) has already told the person why, so the command only has to stop.
- **Names:** functions are `PascalCase` (`HasPermission`), variables `camelCase`, constants `UPPER_CASE`. A name should say what the thing is (`purgeDurationMs`, not `d`). The only exception is a formula written with the letters of its source (`GetEaster`).
- **Only check for what can happen.** Discord already enforces required options, limits and choices, and the bot writes its own button ids and saved files. Someone leaving, closed DMs, a deleted channel, a double click or a restart do happen, and so do the things that would give the wrong person access or lose data.
- **Errors:** just let them throw. `index.ts` and `events/interactionCreate.ts` log every error, and the person hears "Something went wrong, try again.". Catch one yourself when the person needs to know what to do about it, or when the steps after it still have to run: `Attempt("rename the channel", channel.setName(name))` logs it and gives the problem, and `OkUnless(problem, "Renamed.")` is the answer. In a `catch`, `CouldNot("save the sticky message", error)` does the same. Use `SafeError` when you log an error yourself, a database error contains the values of the query.
- **Data:** things that must be shared and searched live in the database (`db/schema.ts`). Small state the bot can rebuild (giveaways, game sessions, member history) is a JSON file in `cache/`, via `utils/jsonStore.ts`.
- **Whitespace:** every file keeps the indentation it already has (some use tabs, some 4 spaces) and the project uses CRLF line endings. Match the file you are in.

## Checking your change

- `npm run build` type checks everything (nothing is deployed by it).
- `npm run dev` starts the bot with the files as they are.
- `npm run lint` and `npm run format` run Biome.
