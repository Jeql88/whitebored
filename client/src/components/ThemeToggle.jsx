import { Sun, Moon } from "lucide-react";
import { useTheme } from "../theme/ThemeContext";
import IconButton from "./ui/IconButton";

// The light/dark switch in the top bar of the dashboard, account, auth and admin
// pages — the shared IconButton (overhaul slice 43), named for what it does next.
export default function ThemeToggle({ className = "" }) {
  const { theme, toggleTheme } = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <IconButton label={`Switch to ${next} theme`} onClick={toggleTheme} className={className}>
      {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
    </IconButton>
  );
}
