#!/usr/bin/env node
import { runNextCli } from "../lib/next/cli.mjs";

process.exitCode = await runNextCli(process.argv.slice(2), process.env);
