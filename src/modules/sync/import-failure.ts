import "server-only";

const ACCESS_REFUSED =
  "Shopify refused access. Check the app's client ID, client secret and scopes, then start a new import.";

const SHOPIFY_MESSAGES: Record<string, string> = {
  ACCESS_DENIED: ACCESS_REFUSED,
  TOKEN_REFUSED: ACCESS_REFUSED,
  UNAUTHORIZED: ACCESS_REFUSED,
  SHOP_INACTIVE: "The Shopify store is not active, so it cannot be read.",
  IMPORT_FILE_INVALID:
    "StockDesk could not read the file from Shopify. Start a new import.",
};

export const MESSAGES = {
  busy: "Shopify is busy with other exports. The import continues when they are done.",
  notAnswering:
    "Shopify is not answering at the moment. The import continues when it does.",
  failed: "Shopify could not finish its export. Start a new import.",
  cancelled: "The export was cancelled in Shopify. Start a new import.",
  expired: "Shopify no longer has the file for this import. Start a new import.",
  incomplete:
    "The file from Shopify was incomplete, so nothing was removed. Start a new import.",
  unknownRow:
    "Shopify's file has stock for a variant or location it does not list. Nothing was removed. Start a new import.",
  unexpected:
    "Something went wrong several times in a row, so the import stopped. Nothing was removed. Start a new import.",
  invalidRow:
    "Some data from Shopify could not be saved. Nothing was removed. Start a new import.",
};

/** Ends the run. The message is for the user, and the code is for the log. */
export class ImportFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ImportFailure";
  }
}

export function shopifyFailure(code: string) {
  return new ImportFailure(
    code,
    SHOPIFY_MESSAGES[code] ??
      "Shopify refused the import. Start a new one, and check the app in Shopify if it fails again.",
  );
}
