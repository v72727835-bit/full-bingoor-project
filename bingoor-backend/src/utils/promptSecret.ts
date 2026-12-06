import readline from 'readline';

/**
 * Read a secret for a CLI script without it showing in `ps` or shell history:
 *   1. the given env var (CI / non-interactive), else
 *   2. a hidden prompt on a TTY.
 * Secrets as CLI args aren't supported.
 */
export async function readSecret(envVar: string, label: string): Promise<string> {
  const fromEnv = process.env[envVar];
  if (fromEnv) return fromEnv;

  if (!process.stdin.isTTY) {
    throw new Error(`Set ${envVar} in the environment (no interactive terminal to prompt for ${label}).`);
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  // Hide the typed characters.
  const asMutable = rl as unknown as { output?: NodeJS.WriteStream; _writeToOutput?: (s: string) => void };
  asMutable._writeToOutput = (str: string) => {
    if (str.includes(label)) asMutable.output?.write(str);
    // swallow echoed keystrokes
  };
  try {
    const value = await new Promise<string>((resolve) => rl.question(`${label}: `, resolve));
    process.stdout.write('\n');
    return value.trim();
  } finally {
    rl.close();
  }
}
