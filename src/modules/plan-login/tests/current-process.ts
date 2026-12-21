import { codexLogin } from "../index.ts";
import { ORIGINATOR } from "./homes.ts";

const [home, tokenURL] = process.argv.slice(2);
if (home === undefined || tokenURL === undefined) {
  throw new Error("Expected a home and a token URL as arguments.");
}
const login = await codexLogin({ home, originator: ORIGINATOR, tokenURL }).current();
process.stdout.write(JSON.stringify(login));
