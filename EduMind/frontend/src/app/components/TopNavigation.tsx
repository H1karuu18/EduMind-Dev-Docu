import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bell,
  ChevronDown,
  LogOut,
  Menu,
  Search,
  Settings,
  X,
  type LucideIcon,
} from "lucide-react";
import logoImage from "../../imports/Screenshot_2026-05-19_111637.png";
import { getNavItems, type EnterpriseRole, type NavItem } from "./nav/navConfig";
import { ICON_BUTTON, MENU_ITEM, MENU_ITEM_ACTIVE, POPOVER_CONTENT } from "./nav/navStyles";
import { getSupabaseClient, hasSupabaseConfig } from "../supabase";

interface TopNavigationProps {
  currentPage: string;
  onNavigate: (page: string) => void;
  userRole: EnterpriseRole;
  userName: string;
  onLogout: () => void;
}

interface NavigationNotification {
  id: string;
  title: string;
  message: string;
  read: boolean;
}

const notificationPages = new Set([
  "dashboard",
  "peer-review",
  "my-syllabi",
  "submit-syllabus",
  "collaboration",
  "collaborations",
  "lesson-plans",
  "activity-bank",
]);

function initialsFor(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export default function TopNavigation({
  currentPage,
  onNavigate,
  userRole,
  userName,
  onLogout,
}: TopNavigationProps) {
  const [openMenu, setOpenMenu] = useState<"nav" | "notifications" | "settings" | "profile" | null>(null);
  const [search, setSearch] = useState("");
  const [notifications, setNotifications] = useState<NavigationNotification[]>([]);
  const unreadCount = notifications.filter((notification) => !notification.read).length;
  const shellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hasSupabaseConfig()) return;
    let active = true;
    void (async () => {
      const client = getSupabaseClient();
      const { data: auth } = await client.auth.getUser();
      if (!auth.user) return;
      const { data } = await client.from("notifications")
        .select("id,title,message,read")
        .eq("user_id", auth.user.id)
        .order("created_at", { ascending: false })
        .limit(10);
      if (active) setNotifications((data as NavigationNotification[]) ?? []);
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (shellRef.current && !shellRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  const toggleMenu = (menu: Exclude<typeof openMenu, null>) => {
    setOpenMenu((current) => (current === menu ? null : menu));
  };

  const navigateFromMenu = (item: NavItem) => {
    onNavigate(item.id);
    setOpenMenu(null);
  };

  const openNotification = (target?: { page?: string }) => {
    const page =
      target?.page && notificationPages.has(target.page)
        ? target.page
        : "dashboard";
    setOpenMenu(null);
    onNavigate(page);
  };

  const roleLabel =
    userRole === "faculty"
      ? "Faculty Member"
      : userRole === "executive_director"
        ? "Reviewer · Executive Director"
        : userRole === "system_admin" ? "System Admin" : "Institutional Administrator";
  const navItems = getNavItems(userRole);

  return (
    <header
      ref={shellRef}
      className="fixed inset-x-0 top-0 z-40 h-16 border-b border-white/10 bg-[#1E3A5F] text-white"
    >
      <div className="flex h-full items-center gap-3 px-3 sm:px-5">
        <button
          type="button"
          aria-label={openMenu === "nav" ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={openMenu === "nav"}
          onClick={() => toggleMenu("nav")}
          className={ICON_BUTTON}
        >
          {openMenu === "nav" ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>

        <img src={logoImage} alt="EduMind" className="hidden h-10 w-auto rounded-md bg-white object-contain p-1 sm:block" />

        <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2 sm:gap-3">
          <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/15 bg-white/10 px-3 text-white/80 transition-colors duration-200 hover:bg-white/15 focus-within:border-white/40 sm:max-w-72">
            <Search className="h-4 w-4 shrink-0" />
            <span className="sr-only">Search</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search..."
              className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/60"
            />
          </label>

          <TopIcon
            label="Notifications"
            open={openMenu === "notifications"}
            onClick={() => toggleMenu("notifications")}
            icon={Bell}
            badge={unreadCount || undefined}
          />
          <TopIcon
            label="Settings"
            open={openMenu === "settings"}
            onClick={() => toggleMenu("settings")}
            icon={Settings}
          />

          <button
            type="button"
            aria-label="Open profile menu"
            aria-expanded={openMenu === "profile"}
            onClick={() => toggleMenu("profile")}
            className="ml-0.5 flex h-10 max-w-[230px] cursor-pointer items-center gap-2 rounded-lg px-1.5 transition-colors duration-200 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E63946] text-xs font-bold">
              {initialsFor(userName)}
            </span>
            <span className="hidden min-w-0 text-left md:block">
              <span className="block truncate text-xs font-semibold">{userName}</span>
              <span className="block truncate text-[10px] text-white/65">{roleLabel}</span>
            </span>
            <ChevronDown className="hidden h-4 w-4 text-white/70 md:block" />
          </button>
        </div>
      </div>

      {openMenu === "nav" && (
        <nav
          aria-label="Primary navigation"
          className="absolute left-3 top-[58px] w-[280px] max-w-[calc(100vw-1.5rem)] origin-top-left rounded-xl border border-[#E2E8F0] bg-white p-2 text-[#4A5568] shadow-2xl animate-in fade-in zoom-in-95 slide-in-from-top-2 duration-200"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              currentPage === item.id ||
              item.aliases?.includes(currentPage) === true;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateFromMenu(item)}
                className={`${MENU_ITEM} flex w-full items-center ${isActive ? MENU_ITEM_ACTIVE : ""}`}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {openMenu === "notifications" && (
        <PopoverPanel title="Notifications" className="right-28 text-[#1A202C] sm:right-32">
          {notifications.length === 0 && (
            <div className="px-4 py-3 text-sm text-[#718096]">You have no alerts.</div>
          )}
          {notifications.map((notification) => (
            <button
              key={notification.id}
              type="button"
              onClick={() => openNotification({ page: "notifications" })}
              className={`w-full cursor-pointer px-4 py-3 text-left text-sm text-[#1A202C] transition-colors ${
                !notification.read ? "bg-[#EBF4FF]" : "bg-white"
              } hover:bg-[#DCE6F5] focus-visible:bg-[#DCE6F5] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#1E3A5F]`}
            >
              <strong className="text-[#1E3A5F]">{notification.title}</strong>
              <span className="mt-1 block text-xs text-[#4A5568]">{notification.message}</span>
            </button>
          ))}
        </PopoverPanel>
      )}

      {openMenu === "settings" && (
        <PopoverPanel title="Settings" className="right-16 sm:right-20">
          <button type="button" className="w-full px-4 py-3 text-left text-sm hover:bg-[#F1F5F9]">
            Account settings
          </button>
          <button type="button" className="w-full px-4 py-3 text-left text-sm hover:bg-[#F1F5F9]">
            Preferences
          </button>
        </PopoverPanel>
      )}

      {openMenu === "profile" && (
        <PopoverPanel title={userName} className="right-3">
          <div className="px-4 py-2 text-xs text-[#718096]">{roleLabel}</div>
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-[#E63946] transition-colors duration-200 hover:bg-red-50 focus-visible:bg-red-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#E63946]"
          >
            <LogOut className="h-4 w-4" />
            Log Out
          </button>
        </PopoverPanel>
      )}
    </header>
  );
}

function TopIcon({
  label,
  open,
  onClick,
  icon: Icon,
  badge,
}: {
  label: string;
  open: boolean;
  onClick: () => void;
  icon: LucideIcon;
  badge?: number;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-expanded={open}
      title={label}
      onClick={onClick}
      className={`relative ${ICON_BUTTON}`}
    >
      <Icon className="h-5 w-5" />
      {badge ? (
        <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E63946] px-1 text-[10px] font-bold text-white">
          {badge}
        </span>
      ) : null}
    </button>
  );
}

function PopoverPanel({
  title,
  className,
  children,
}: {
  title: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <div
      role="dialog"
      aria-label={title}
      className={`absolute top-[58px] w-72 max-w-[calc(100vw-1.5rem)] origin-top-right overflow-hidden ${POPOVER_CONTENT} animate-in fade-in zoom-in-95 slide-in-from-top-2 ${className}`}
    >
      <div className="border-b border-[#E2E8F0] px-4 py-3 text-sm font-semibold text-[#1A202C]">
        {title}
      </div>
      {children}
    </div>
  );
}
