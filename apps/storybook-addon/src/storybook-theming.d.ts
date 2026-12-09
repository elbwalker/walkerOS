import type {
  styled as emotionStyled,
  ThemeProvider as emotionThemeProvider,
  useTheme as emotionUseTheme,
} from 'storybook/theming/emotion';

// storybook/theming serves styled, ThemeProvider and useTheme at runtime in Storybook 10 and
// 11; its 11 types name only create and themes. Importing from
// storybook/theming/emotion instead would break Storybook 10.
declare module 'storybook/theming' {
  export const styled: typeof emotionStyled;
  export const ThemeProvider: typeof emotionThemeProvider;
  export const useTheme: typeof emotionUseTheme;
}
