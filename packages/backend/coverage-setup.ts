// Some tests end with process.exit(0), and then Bun writes no coverage. Its test runner ends by itself.
const exit = process.exit;
process.exit = ((code) => {
  if (code) exit(code);
}) as typeof process.exit;
