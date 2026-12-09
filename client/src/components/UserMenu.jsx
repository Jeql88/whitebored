import { useNavigate } from "react-router-dom";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Settings, LogOut, ShieldCheck } from "lucide-react";
import { useSession, authClient } from "../lib/auth-client";
import { useIsAdmin } from "../hooks/useIsAdmin";
import { getInitials, getColorForName } from "../utils/userColor";
import IconButton from "./ui/IconButton";

// Avatar button + account menu (Account settings / Admin panel / Logout), shared by
// the dashboard and the editor top bar.
//
// A Radix DropdownMenu (overhaul slice 39): it opens on click, Enter or Space,
// moves with the arrow keys, closes on Escape or an outside click, gives focus
// back to the avatar, and flips to stay on screen near a window edge — none of
// which is hand-written here any more.
const ITEM =
  "flex w-full cursor-pointer select-none items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm outline-none " +
  "transition-colors duration-(--motion-fast) data-[highlighted]:bg-[var(--surface-hover)]";

export default function UserMenu() {
  const navigate = useNavigate();
  const { data: session } = useSession();
  const { isAdmin } = useIsAdmin();
  const name = session?.user?.name || session?.user?.email || "Guest";

  const logout = async () => {
    await authClient.signOut();
    navigate("/login");
  };

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <IconButton
          label={`Account menu for ${name}`}
          className="rounded-full! text-caption font-semibold text-white! ring-2 ring-transparent hover:ring-brand-500/40 data-[state=open]:ring-brand-500/60"
          style={{ background: getColorForName(name) }}
        >
          {getInitials(name)}
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className="z-50 w-52 rounded-popover border border-[var(--surface-border)] bg-[var(--surface-card)] p-1 shadow-popover"
        >
          <DropdownMenu.Label className="px-2.5 py-2 text-xs text-[var(--surface-muted)]">
            Signed in as <span className="font-semibold text-[var(--surface-text)]">{name}</span>
          </DropdownMenu.Label>
          <DropdownMenu.Separator className="my-1 h-px bg-[var(--surface-border)]" />
          <DropdownMenu.Item onSelect={() => navigate("/account")} className={`${ITEM} text-[var(--surface-text)]`}>
            <Settings size={15} /> Account settings
          </DropdownMenu.Item>
          {isAdmin && (
            <DropdownMenu.Item
              onSelect={() => navigate("/admin")}
              className={`${ITEM} text-brand-600 dark:text-brand-300`}
            >
              <ShieldCheck size={15} /> Admin panel
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item
            onSelect={logout}
            className={`${ITEM} text-red-600 data-[highlighted]:bg-red-50 dark:data-[highlighted]:bg-red-500/10`}
          >
            <LogOut size={15} /> Logout
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
