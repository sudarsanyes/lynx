import type { ViewId } from "../types";

const navigationItems: {
  id: ViewId;
  label: string;
  accessibleLabel: string;
}[] = [
  { id: "mood", label: "mood", accessibleLabel: "Mood" },
  { id: "now-playing", label: "now", accessibleLabel: "Now Playing" },
  { id: "settings", label: "settings", accessibleLabel: "Settings" },
];

type PrimaryNavigationProps = {
  activeView: ViewId;
  onSelect: (view: ViewId) => void;
};

export function PrimaryNavigation({
  activeView,
  onSelect,
}: PrimaryNavigationProps) {
  return (
    <nav className="primary-navigation" aria-label="Main navigation">
      {navigationItems.map((item) => (
        <button
          key={item.id}
          className={
            "navigation-link" +
            (activeView === item.id ? " navigation-link-active" : "")
          }
          type="button"
          aria-label={item.accessibleLabel}
          aria-current={activeView === item.id ? "page" : undefined}
          onClick={() => onSelect(item.id)}
        >
          {item.label}
        </button>
      ))}
    </nav>
  );
}