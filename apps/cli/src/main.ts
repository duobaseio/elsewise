#!/usr/bin/env node

import { CliError } from './error';
import { createProgram } from './program';

try {
  await createProgram().parseAsync();
} catch (error) {
  if (!(error instanceof CliError)) {
    throw error;
  }
  console.error(error.message);
  process.exitCode = 1;
}
