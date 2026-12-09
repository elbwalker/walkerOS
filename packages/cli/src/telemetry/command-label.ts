/**
 * The command label for a run that skipped the action hooks (`--version`,
 * `--help`, a parse error). The first word of `argv` is sent only when it
 * names a registered command, so a typed path or value never leaves the
 * machine.
 */
export function fallbackCommandLabel(
  argv: string[],
  commands: string[],
): string {
  const word = argv.find((a) => !a.startsWith('-'));
  if (word !== undefined) return commands.includes(word) ? word : 'unknown';
  if (argv.includes('--version') || argv.includes('-V')) return '--version';
  if (argv.includes('--help') || argv.includes('-h')) return '--help';
  return '';
}
