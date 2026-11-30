import { useState, useRef, useEffect } from "react";

// Preset color palette
const PRESET_COLORS = [
  // Row 1 - Basic colors
  "#000000",
  "#434343",
  "#666666",
  "#999999",
  "#b7b7b7",
  "#cccccc",
  "#d9d9d9",
  "#efefef",
  "#f3f3f3",
  "#ffffff",
  // Row 2 - Reds
  "#980000",
  "#ff0000",
  "#ff9900",
  "#ffff00",
  "#00ff00",
  "#00ffff",
  "#4a86e8",
  "#0000ff",
  "#9900ff",
  "#ff00ff",
  // Row 3 - Lighter versions
  "#e6b8af",
  "#f4cccc",
  "#fce5cd",
  "#fff2cc",
  "#d9ead3",
  "#d0e0e3",
  "#c9daf8",
  "#cfe2f3",
  "#d9d2e9",
  "#ead1dc",
  // Row 4 - Medium versions
  "#dd7e6b",
  "#ea9999",
  "#f9cb9c",
  "#ffe599",
  "#b6d7a8",
  "#a2c4c9",
  "#a4c2f4",
  "#9fc5e8",
  "#b4a7d6",
  "#d5a6bd",
  // Row 5 - Darker versions
  "#cc4125",
  "#e06666",
  "#f6b26b",
  "#ffd966",
  "#93c47d",
  "#76a5af",
  "#6d9eeb",
  "#6fa8dc",
  "#8e7cc3",
  "#c27ba0",
  // Row 6 - Darkest versions
  "#a61c00",
  "#cc0000",
  "#e69138",
  "#f1c232",
  "#6aa84f",
  "#45818e",
  "#3c78d8",
  "#3d85c6",
  "#674ea7",
  "#a64d79",
];

// Theme colors (matching the app's design)
const THEME_COLORS = [
  { name: "Primary", value: "#6366f1" },
  { name: "Secondary", value: "#e2e8f0" },
  { name: "Accent", value: "#f59e0b" },
  { name: "Destructive", value: "#ef4444" },
  { name: "Muted", value: "#94a3b8" },
  { name: "Card", value: "#ffffff" },
  { name: "Background", value: "#f8fafc" },
];

// Border color presets
const BORDER_COLORS = [
  "#000000",
  "#374151",
  "#6b7280",
  "#9ca3af",
  "#d1d5db",
  "#e5e7eb",
  "#f3f4f6",
  "#ffffff",
  "#dc2626",
  "#ea580c",
  "#d97706",
  "#ca8a04",
  "#65a30d",
  "#16a34a",
  "#0d9488",
  "#0891b2",
  "#2563eb",
  "#4f46e5",
  "#7c3aed",
  "#9333ea",
  "#c026d3",
  "#db2777",
  "#e11d48",
  "#be123c",
];

type ColorPickerProps = {
  value?: string;
  onChange: (color: string | undefined) => void;
  disabled?: boolean;
  type?: "text" | "bg";
  showBorderColors?: boolean;
};

export function ColorPicker({
  value,
  onChange,
  disabled = false,
  type = "text",
  showBorderColors = false,
}: ColorPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [customColor, setCustomColor] = useState(value ?? "#000000");
  const [recentColors, setRecentColors] = useState<string[]>([]);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleColorSelect = (color: string) => {
    onChange(color);
    setCustomColor(color);
    // Add to recent colors
    setRecentColors((prev) => {
      const filtered = prev.filter((c) => c !== color);
      return [color, ...filtered].slice(0, 10);
    });
    setIsOpen(false);
  };

  const handleClear = () => {
    onChange(undefined);
    setIsOpen(false);
  };

  const label = type === "text" ? "A" : "⬛";
  const title = type === "text" ? "Text color" : "Cell background";

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1 h-8 rounded border border-border bg-background px-2 text-xs hover:bg-accent disabled:opacity-40"
        title={title}
      >
        <span className="text-xs font-medium">{label}</span>
        <div
          className="h-4 w-4 rounded border border-border"
          style={{ backgroundColor: value ?? "#000000" }}
        />
      </button>

      {isOpen && (
        <div className="absolute top-full left-0 z-50 mt-1 w-72 rounded-lg border border-border bg-background shadow-lg">
          <div className="p-2">
            {/* Custom color input */}
            <div className="mb-2 flex items-center gap-2">
              <input
                type="color"
                value={customColor}
                onChange={(e) => setCustomColor(e.target.value)}
                className="h-8 w-8 cursor-pointer border-0 p-0"
              />
              <input
                type="text"
                value={customColor}
                onChange={(e) => setCustomColor(e.target.value)}
                className="h-8 flex-1 rounded border border-border bg-background px-2 font-mono text-xs"
                placeholder="#000000"
              />
              <button
                type="button"
                onClick={() => handleColorSelect(customColor)}
                className="h-8 rounded bg-primary px-2 text-xs text-primary-foreground hover:bg-primary/80"
              >
                Apply
              </button>
            </div>

            {/* Theme colors */}
            <div className="mb-2">
              <div className="mb-1 text-xs font-medium text-muted-foreground">Theme</div>
              <div className="flex flex-wrap gap-1">
                {THEME_COLORS.map((tc) => (
                  <button
                    key={tc.value}
                    type="button"
                    onClick={() => handleColorSelect(tc.value)}
                    className="h-6 w-6 rounded border border-border hover:scale-110 transition-transform"
                    style={{ backgroundColor: tc.value }}
                    title={tc.name}
                  />
                ))}
              </div>
            </div>

            {/* Preset colors */}
            <div className="mb-2">
              <div className="mb-1 text-xs font-medium text-muted-foreground">Standard</div>
              <div className="grid grid-cols-10 gap-0.5">
                {PRESET_COLORS.map((color, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => handleColorSelect(color)}
                    className="h-5 w-5 rounded-sm border border-border hover:scale-110 transition-transform"
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>

            {/* Border colors */}
            {showBorderColors && (
              <div className="mb-2">
                <div className="mb-1 text-xs font-medium text-muted-foreground">Border Colors</div>
                <div className="grid grid-cols-8 gap-0.5">
                  {BORDER_COLORS.map((color, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleColorSelect(color)}
                      className="h-5 w-5 rounded-sm border border-border hover:scale-110 transition-transform"
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Recent colors */}
            {recentColors.length > 0 && (
              <div className="mb-2">
                <div className="mb-1 text-xs font-medium text-muted-foreground">Recent</div>
                <div className="flex flex-wrap gap-1">
                  {recentColors.map((color, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleColorSelect(color)}
                      className="h-6 w-6 rounded border border-border hover:scale-110 transition-transform"
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Clear button */}
            <button
              type="button"
              onClick={handleClear}
              className="w-full h-7 rounded border border-border bg-background text-xs hover:bg-accent"
            >
              Clear color
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
