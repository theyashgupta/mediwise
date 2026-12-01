import { useT } from "@/common/hooks/use-locale";
import type { Theme } from "@/common/hooks/use-theme";

type ThemeChoiceProps = {
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
};

const options = ["light", "dark", "system"] as const;

export function ThemeChoice({ theme, onThemeChange }: ThemeChoiceProps) {
  const t = useT().settings.theme;
  return (
    <fieldset className="flex gap-1 rounded-lg bg-muted p-1 lg:w-80">
      <legend className="sr-only">{t.label}</legend>
      {options.map((option) => (
        <label
          key={option}
          className="flex h-11 flex-1 cursor-pointer items-center justify-center rounded-md px-3 text-sm whitespace-nowrap text-muted-foreground transition-colors has-checked:bg-card has-checked:font-medium has-checked:text-foreground has-checked:shadow-xs has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50 md:h-8"
        >
          <input
            type="radio"
            name="theme"
            value={option}
            checked={theme === option}
            onChange={() => onThemeChange(option)}
            className="sr-only"
          />
          {t[option]}
        </label>
      ))}
    </fieldset>
  );
}
