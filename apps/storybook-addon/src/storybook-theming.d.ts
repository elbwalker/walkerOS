import type {
  styled as emotionStyled,
  useTheme as emotionUseTheme,
} from 'storybook/theming/emotion';

// storybook/theming serves styled and useTheme at runtime in Storybook 10 and
// 11; its 11 types name only create and themes. Importing from
// storybook/theming/emotion instead would break Storybook 10.
declare module 'storybook/theming' {
  export const styled: typeof emotionStyled;
  export const useTheme: typeof emotionUseTheme;
}
