#!/usr/bin/env node

import { log } from '@clack/prompts';
import { messageOf } from './error';
import { createProgram } from './program';

try {
  await createProgram().parseAsync();
} catch (error) {
  log.error(messageOf(error), { output: process.stderr });
  process.exitCode = 1;
}
