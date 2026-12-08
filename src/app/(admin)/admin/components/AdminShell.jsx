"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Tags,
  PlusCircle,
  Globe2,
  Star,
  HelpCircle,
  MapPin,
  FolderTree,
  FileText,
  Newspaper,
  Route,
  Store,
  Sparkles,
  Library,
  ShieldCheck,
  Search,
  Menu,
  ChevronLeft,
  PanelLeftClose,
  LogOut,
  Inbox,
  Wrench,
  Handshake,
  Wallet,
  BriefcaseBusiness,
  Users,
  CalendarClock,
  BarChart3,
  Settings,
} from "lucide-react";
import { canAccess, pageModule, TEAMS } from "@/lib/adminAccess";

const NAV = [
  {
    label: "Overview",
    items: [{ href: "/admin", icon: LayoutDashboard, name: "Dashboard", exact: true }],
  },
  {
    label: "Leads",
    items: [{ href: "/admin/contact_us", icon: Inbox, name: "Contact Us" }],
  },
  {
    label: "Partners",
    items: [
      { href: "/admin/partners", icon: Handshake, name: "Partners", exact: true, badge: "partners" },
      { href: "/admin/partners/leads", icon: Inbox, name: "Partner Leads", badge: "leads" },
      { href: "/admin/partners/locations", icon: MapPin, name: "Partner Localities", badge: "localities" },
      { href: "/admin/partners/payments", icon: Wallet, name: "Partner Payments" },
    ],
  },
  {
    label: "Careers",
    items: [
      { href: "/admin/careers", icon: LayoutDashboard, name: "Careers Dashboard", exact: true },
      { href: "/admin/careers/jobs", icon: BriefcaseBusiness, name: "Job Listings", exact: true },
      { href: "/admin/careers/jobs/new", icon: PlusCircle, name: "Add New Job", exact: true },
      { href: "/admin/careers/applications", icon: Users, name: "Applications" },
      { href: "/admin/careers/interviews", icon: CalendarClock, name: "Interviews" },
      { href: "/admin/careers/reports", icon: BarChart3, name: "Recruitment Reports" },
      { href: "/admin/careers/settings", icon: Settings, name: "Career Settings" },
    ],
  },
  {
    label: "Catalogue",
    items: [
      { href: "/admin/brand_edits", icon: Tags, name: "Brands" },
      { href: "/admin/brand_rollout", icon: PlusCircle, name: "Add Brand" },
      { href: "/admin/category_edits", icon: FolderTree, name: "Categories" },
      { href: "/admin/services", icon: Wrench, name: "Services" },
      { href: "/admin/city_edits", icon: MapPin, name: "Cities" },
      { href: "/admin/localities", icon: MapPin, name: "Localities" },
      { href: "/admin/store_locator", icon: Store, name: "Store Locator" },
      { href: "/admin/city_category", icon: FileText, name: "Pages" },
    ],
  },
  {
    label: "Content",
    items: [
      { href: "/admin/blogs", icon: Newspaper, name: "Blogs" },
      { href: "/admin/blog-categories", icon: Newspaper, name: "Blog Categories" },
      { href: "/admin/other_cities", icon: Globe2, name: "Homepage Cities" },
      { href: "/admin/page_reviews", icon: Star, name: "Page Reviews" },
      { href: "/admin/page_faqs", icon: HelpCircle, name: "Home FAQs" },
    ],
  },
  {
    label: "AI",
    items: [
      // exact: the library lives under this path and gets its own entry.
      { href: "/admin/ai_content", icon: Sparkles, name: "AI Content", exact: true },
      { href: "/admin/ai_content/library", icon: Library, name: "Content Manager" },
    ],
  },
  {
    label: "System",
    items: [
      { href: "/admin/redirects", icon: Route, name: "Redirects" },
      // Only rendered for super admins (see filter below).
      { href: "/admin/admins", icon: ShieldCheck, name: "Admins", superOnly: true },
    ],
  },
];

const TITLES = {
  "/admin": "Dashboard",
  "/admin/brand_edits": "Brands",
  "/admin/brand_rollout": "Add Brand",
  "/admin/category_edits": "Categories",
  "/admin/city_edits": "Cities",
  "/admin/services": "Services",
  "/admin/store_locator": "Store Locator",
  "/admin/city_category": "Pages",
  "/admin/blogs": "Blogs",
  "/admin/blog-categories": "Blog Categories",
  "/admin/other_cities": "Homepage Cities",
  "/admin/ai_content": "AI Content",
  "/admin/ai_content/library": "Content Manager",
  "/admin/contact_us": "Contact Us Enquiries",
  "/admin/partners": "Partners",
  "/admin/partners/locations": "Partner Localities",
  "/admin/partners/services": "Partner Service Catalogue",
  "/admin/partners/leads": "Partner Leads",
  "/admin/partners/payments": "Partner Payments",
  "/admin/careers": "Careers",
  "/admin/careers/jobs": "Job Listings",
  "/admin/careers/jobs/new": "Add New Job",
  "/admin/careers/applications": "Applications",
  "/admin/careers/interviews": "Interviews",
  "/admin/careers/reports": "Recruitment Reports",
  "/admin/careers/settings": "Career Settings",
  "/admin/redirects": "Redirects",
  "/admin/admins": "Admins",
};

const initials = (name = "", email = "") => {
  const base = (name || email || "AD").trim();
  const parts = base.split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return base.slice(0, 2).toUpperCase();
};

export default function AdminShell({ children }) {
  const pathname = usePathname() || "/admin";
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [alerts, setAlerts] = useState(null);

  // The login screen renders bare (no sidebar / topbar).
  const isLogin = pathname === "/admin/login";

  // Re-checked on every navigation: /me refreshes the session from the
  // database, so section changes by a super admin apply straight away.
  useEffect(() => {
    if (isLogin) return;
    let alive = true;
    fetch("/api/admin/auth/me")
      .then((r) => {
        if (r.status === 401) window.location.assign("/admin/login");
        return r.json();
      })
      .then((d) => alive && d.success && setUser(d.user))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isLogin, pathname]);

  const canPartners = !!user && canAccess(user, "partners");

  // Partner notification badge (new applications, locality requests,
  // reported leads, failed CRM forwards) — refreshed every minute.
  useEffect(() => {
    if (isLogin || !canPartners) return;
    let alive = true;
    const load = () =>
      fetch("/api/admin/partners/notifications")
        .then((r) => r.json())
        .then((d) => alive && d.success && setAlerts(d.data))
        .catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [isLogin, pathname, canPartners]);

  const badgeCount = (key) =>
    !alerts ? 0 : key === "partners" ? (alerts.pending_applications || 0) + (alerts.change_requests || 0) : key === "localities" ? alerts.locality_requests || 0 : key === "leads" ? (alerts.lead_issues || 0) + (alerts.crm_failed || 0) : 0;

  if (isLogin) return <>{children}</>;

  const isActive = (item) =>
    item.exact ? pathname === item.href : pathname.startsWith(item.href);

  const title =
    TITLES[pathname] ||
    (pathname.startsWith("/admin/partners/")
      ? "Partner Review"
      : pathname.startsWith("/admin/careers/jobs/")
      ? "Edit Job"
      : pathname.startsWith("/admin/careers/applications/")
      ? "Candidate Profile"
      : "Admin");

  const logout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/admin/auth/logout", { method: "POST" });
    } catch {}
    window.location.assign("/admin/login");
  };

  return (
    <div className="adm-root">
      <div className="adm-layout">
        {/* Sidebar */}
        <aside
          className={`adm-sidebar ${collapsed ? "collapsed" : ""} ${
            mobileOpen ? "mobile-open" : ""
          }`}
        >
          <div className="adm-brandbar">
            <div className="adm-brandmark">MS</div>
            {!collapsed && (
              <div className="adm-brandtext">
                <b>Mr. Service Expert</b>
                <p className="text-[12px]">Admin Console</p>
              </div>
            )}
          </div>

          <nav className="adm-nav">
            {NAV.map((group) => {
              // Sections this admin may open (super admin: all; HR: careers; …).
              const items = user ? group.items.filter((it) => canAccess(user, pageModule(it.href))) : [];
              if (!items.length) return null;
              return (
                <div key={group.label}>
                  <div className="adm-navlabel">{group.label}</div>
                  {items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={`adm-navitem ${isActive(item) ? "active" : ""}`}
                        title={item.name}
                      >
                        <span style={{ position: "relative", display: "inline-flex" }}>
                          <Icon strokeWidth={2} />
                          {item.badge && badgeCount(item.badge) > 0 && collapsed && (
                            <span
                              aria-hidden="true"
                              style={{ position: "absolute", top: -4, right: -6, width: 9, height: 9, borderRadius: 9, background: "#ef4444" }}
                            />
                          )}
                        </span>
                        <span className="adm-navtxt">{item.name}</span>
                        {item.badge && badgeCount(item.badge) > 0 && !collapsed && (
                          <span
                            title={
                              item.badge === "partners"
                                ? `${alerts.pending_applications} application(s), ${alerts.change_requests || 0} profile change(s) to review`
                                : item.badge === "localities"
                                ? `${alerts.locality_requests} locality request(s) from partners`
                                : `${alerts.lead_issues} problem report(s), ${alerts.crm_failed} failed CRM forward(s)`
                            }
                            style={{ marginLeft: "auto", minWidth: 20, height: 20, padding: "0 6px", borderRadius: 10, background: "#ef4444", color: "#fff", fontSize: 11, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center" }}
                          >
                            {badgeCount(item.badge)}
                            <span className="sr-only"> notifications</span>
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              );
            })}
          </nav>

          <div className="adm-sidefoot">
            <div className="adm-userchip">
              <div className="adm-avatar">{initials(user?.name, user?.email)}</div>
              {!collapsed && (
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {user?.name || "…"}
                  </b>
                  <small style={{ textTransform: "capitalize" }}>
                    {user
                      ? user.role === "super_admin"
                        ? "Super admin"
                        : `Admin${TEAMS[user.team] ? ` · ${TEAMS[user.team].label}` : ""}`
                      : "Loading"}
                  </small>
                </div>
              )}
              {!collapsed && (
                <button
                  className="adm-iconbtn"
                  style={{ width: 32, height: 32, color: "#c9b9ef" }}
                  title="Sign out"
                  aria-label="Sign out"
                  onClick={logout}
                  disabled={loggingOut}
                >
                  <LogOut size={17} />
                </button>
              )}
            </div>
          </div>
        </aside>

        {/* Mobile overlay */}
        {mobileOpen && (
          <div className="adm-overlay" onClick={() => setMobileOpen(false)} />
        )}

        {/* Main */}
        <div className={`adm-main ${collapsed ? "collapsed" : ""}`}>
          <header className="adm-topbar">
            <button
              className="adm-iconbtn adm-menu-mobile"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={20} />
            </button>
            <button
              className="adm-iconbtn adm-collapse-btn"
              onClick={() => setCollapsed((c) => !c)}
              aria-label="Toggle sidebar"
              title="Toggle sidebar"
            >
              {collapsed ? <PanelLeftClose size={20} /> : <ChevronLeft size={20} />}
            </button>

            <span className="adm-topbar-title">{title}</span>

            <div className="adm-search" style={{ marginLeft: "auto" }}>
              <Search size={17} />
              <input placeholder="Search the console…" aria-label="Search" />
            </div>

            <button
              className="adm-iconbtn"
              title="Sign out"
              aria-label="Sign out"
              onClick={logout}
              disabled={loggingOut}
            >
              <LogOut size={19} />
            </button>
            <div className="adm-avatar" style={{ width: 38, height: 38 }}>
              {initials(user?.name, user?.email)}
            </div>
          </header>

          <main className="adm-content">{children}</main>
        </div>
      </div>
    </div>
  );
}
