import { DiscordAPIError, HTTPError } from "discord.js";

export const IsDiscordError = (error: unknown, ...codes: number[]): boolean => error instanceof DiscordAPIError && typeof error.code === "number" && codes.includes(error.code);

const KNOWN: Record<number, string> = {
	10003: "That channel doesn't exist anymore.",
	10008: "That message doesn't exist anymore.",
	50001: "I can't see that channel.",
	50007: "I can't send a message to that user.",
	50013: "I'm missing a permission, or my role is below the one I need to change.",
};

// drizzle puts the query and its values (emails, ids) in the message, so that never goes to a log or a reply
function IsDatabaseError(error: unknown): error is Error {
	return error instanceof Error && (error.name === "DrizzleQueryError" || error.message.startsWith("Failed query"));
}

function HideTokens(url: string): string {
	return url.replace(/\/(interactions|webhooks)\/(\d+)\/[^/?]+/g, "/$1/$2/:token");
}

export function SafeError(error: unknown): unknown {
	if (error instanceof DiscordAPIError || error instanceof HTTPError) {
		// the error itself also has what was sent, a lookup reply has emails in it
		const where = `${error.method} ${HideTokens(error.url)} (status ${error.status})`;
		const stack = (error.stack ?? "").split("\n").slice(1).join("\n");
		return `${error.name}: ${error.message}\n    on ${where}\n${stack}`;
	}
	if (!IsDatabaseError(error)) return error;

	const cause = error.cause instanceof Error ? error.cause : null;
	const code = cause && "code" in cause ? String(cause.code) : "unknown";
	return `Database error (code ${code}): ${cause?.message ?? "no details"}`;
}

function ExplainError(error: unknown): string {
	if (IsDatabaseError(error)) return "Something went wrong with the database.";

	if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "number" && KNOWN[error.code]) {
		return KNOWN[error.code];
	}
	return error instanceof Error ? error.message : String(error);
}

export function CouldNot(what: string, error: unknown): string {
	console.error(`Could not ${what}:`, SafeError(error));
	return `Couldn't ${what}: ${ExplainError(error)}`;
}

export const Attempt = (what: string, action: Promise<unknown>): Promise<Problem | null> =>
	action.then(
		() => null,
		(error) => CouldNot(what, error),
	);
