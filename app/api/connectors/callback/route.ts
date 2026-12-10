import { finishConnector } from "@/lib/connectorCallback";

/** Providers send the browser here after consent. */
export async function GET(request: Request) {
  return finishConnector(request);
}
