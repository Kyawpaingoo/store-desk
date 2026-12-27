import "server-only";
import { redact, redactText } from "./redact";
import { requestContext } from "./request-context";

type Level = "info" | "warn" | "error";
type Fields = Record<string, unknown>;

function write(level: Level, message: string, fields?: Fields) {
  const details = redact({ ...requestContext.getStore(), ...fields }) as Fields;
  console[level](
    JSON.stringify({
      ...details,
      time: new Date().toISOString(),
      level,
      message: redactText(message),
    }),
  );
}

export const logger = {
  info: (message: string, fields?: Fields) => write("info", message, fields),
  warn: (message: string, fields?: Fields) => write("warn", message, fields),
  error: (message: string, fields?: Fields) => write("error", message, fields),
};
