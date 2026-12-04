// The manager build loads a stylesheet as its text (tsup.config.ts).
declare module '*.css' {
  const css: string;
  export default css;
}
