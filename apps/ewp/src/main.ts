#!/usr/bin/env node

import { log } from '@clack/prompts';
import { CliError } from './error';
import { createProgram } from './program';

try {
  await createProgram().parseAsync();
} catch (error) {
  if (!(error instanceof CliError)) {
    throw error;
  }
  log.error(error.message, { output: process.stderr });
  process.exitCode = 1;
}
