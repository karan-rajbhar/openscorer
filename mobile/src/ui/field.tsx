import { Search, X } from "lucide-react-native";
import { useState } from "react";
import { TextInput, View, type TextInputProps } from "react-native";
import { IconButton } from "./button";
import { T } from "./text";
import { font, radius, TOUCH, useColors } from "./theme";

interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string | null;
}

export function Field({ label, hint, error, style, ...rest }: FieldProps) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T v="label">{label}</T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.mutedText}
        maxFontSizeMultiplier={1.4}
        {...rest}
        onFocus={(e) => { setFocused(true); rest.onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); rest.onBlur?.(e); }}
        style={[
          {
            minHeight: TOUCH + 2, borderRadius: radius.md, borderWidth: focused || error ? 2 : 1,
            borderColor: error ? colors.danger : focused ? colors.primary : colors.input,
            paddingHorizontal: focused || error ? 13 : 14, paddingVertical: 10,
            backgroundColor: colors.card, color: colors.foreground, fontFamily: font.medium, fontSize: 16,
          },
          style,
        ]}
      />
      {error ? <T v="small" c="danger" accessibilityLiveRegion="polite">{error}</T> : hint ? <T v="small" c="muted">{hint}</T> : null}
    </View>
  );
}

/** A search box. Its keyboard never changes while typing (Samsung's keyboard loses letters then). */
export function SearchField({ value, onChange, placeholder, autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", minHeight: TOUCH, borderRadius: radius.full, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.input, paddingLeft: 14, paddingRight: value ? 2 : 14 }}>
      <Search size={18} color={colors.mutedText} />
      <TextInput
        value={value}
        onChangeText={onChange}
        autoFocus={autoFocus}
        placeholder={placeholder}
        placeholderTextColor={colors.mutedText}
        accessibilityLabel={placeholder}
        autoCorrect={false}
        autoCapitalize="words"
        returnKeyType="search"
        maxFontSizeMultiplier={1.4}
        style={{ flex: 1, minHeight: TOUCH - 2, paddingHorizontal: 10, paddingVertical: 8, color: colors.foreground, fontFamily: font.medium, fontSize: 16 }}
      />
      {value ? <IconButton icon={X} label="Clear" onPress={() => onChange("")} size={42} /> : null}
    </View>
  );
}
