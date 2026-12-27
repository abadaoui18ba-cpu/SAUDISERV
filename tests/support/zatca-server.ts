/** The stand-in for ZATCA as a program of its own, for the browser tests (playwright.config.ts): its one argument is the port. */
import { startZatca } from './zatca';

const port = Number(process.argv[2]);
startZatca(port).then(
  () => console.log(`Stand-in for ZATCA on port ${port}`),
  (err: unknown) => {
    console.error(err);
    process.exit(1);
  },
);
