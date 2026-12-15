import { DiscordAPIError, HTTPError } from "discord.js";

/** A failed discord request with one of these codes, like RESTJSONErrorCodes.UnknownMessage */
export const IsDiscordError = (error: unknown, ...codes: number[]): boolean => error instanceof DiscordAPIError && typeof error.code === "number" && codes.includes(error.code);

const KNOWN: Record<number, string> = {
	10003: "That channel doesn't exist anymore.",
	10008: "That message doesn't exist anymore.",
	50001: "I can't see that channel.",
	50007: "I can't send a message to that user.",
	50013: "I'm missing a permission, or my role is below the one I need to change.",
};

/**
 * drizzle puts the whole query and its values in the message (emails, ids), so a database error never goes to a log or a reply as it is
 */
function IsDatabaseError(error: unknown): error is Error {
	return error instanceof Error && (error.name === "DrizzleQueryError" || error.message.startsWith("Failed query"));
}

/**
 * An interaction or webhook url has its token in it, and that token can answer as the bot for a while
 */
export function HideTokens(url: string): string {
	return url.replace(/\/(interactions|webhooks)\/(\d+)\/[^/?]+/g, "/$1/$2/:token");
}

/**
 * The error to put in the console, without the values of a failed query
 * A failed discord request also leaves out what was sent (a lookup reply has emails in it) and the token in its url
 */
export function SafeError(error: unknown): unknown {
	if (error instanceof DiscordAPIError || error instanceof HTTPError) {
		const where = `${error.method} ${HideTokens(error.url)} (status ${error.status})`;
		const stack = (error.stack ?? "").split("\n").slice(1).join("\n");
		return `${error.name}: ${error.message}\n    on ${where}\n${stack}`;
	}
	if (!IsDatabaseError(error)) return error;

	const cause = error.cause instanceof Error ? error.cause : null;
	const code = cause && "code" in cause ? String(cause.code) : "unknown";
	return `Database error (code ${code}): ${cause?.message ?? "no details"}`;
}

export function ExplainError(error: unknown): string {
	if (IsDatabaseError(error)) return "Something went wrong with the database.";

	if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "number" && KNOWN[error.code]) {
		return KNOWN[error.code];
	}
	return error instanceof Error ? error.message : String(error);
}
